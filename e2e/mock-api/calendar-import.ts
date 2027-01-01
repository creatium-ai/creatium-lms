// Events from an .ics file, as far as the journeys need it: whole days with a title, a name and a
// place. Zones, repeated events and everything else that a file can say is a matter of the real API.
import { createHash, randomUUID } from 'node:crypto';
import type { IncomingMessage } from 'node:http';
import {
  CALENDAR_CHANGED_SINCE,
  CalendarImportCheckQuery,
  CalendarImportQuery,
  type CalendarImportCheck,
} from '@open-lms/contracts';
import { failure, type Answer } from './answers.ts';
import { audienceOf, type Kept } from './calendar-events.ts';
import { readText } from './people.ts';

const IMPORT = '/calendar-events/import';
const DAY_MS = 24 * 60 * 60 * 1000;
const FROM_FILE = 'file:';

type Given = Pick<
  Kept,
  'sent' | 'title' | 'place' | 'startsAt' | 'endsAt' | 'allDay' | 'timeZone' | 'link' | 'note'
>;
interface Step {
  state: 'new' | 'changed';
  given: Given;
}

const wrong = (path: string): Answer => failure('validation_failed', [{ path, message: 'mock' }]);

function eventOf(text: string): Given {
  const line = (name: string) => new RegExp(`^${name}[^:]*:(.*)$`, 'm').exec(text)?.[1]?.trim();
  const day = line('DTSTART') ?? '';
  const start = Date.parse(`${day.slice(0, 4)}-${day.slice(4, 6)}-${day.slice(6, 8)}`);
  return {
    sent: `${FROM_FILE}${line('UID')}`,
    title: line('SUMMARY') ?? '',
    place: line('LOCATION') ?? null,
    startsAt: new Date(start).toISOString(),
    endsAt: new Date(start + DAY_MS).toISOString(),
    ...{ allDay: true, timeZone: 'UTC', link: null, note: null },
  };
}

const isSame = (kept: Kept, { title, place, startsAt }: Given): boolean =>
  kept.title === title && kept.place === place && kept.startsAt === startsAt;

function stepsOf(text: string, list: readonly Kept[]) {
  const given = text.split('BEGIN:VEVENT').slice(1).map(eventOf);
  const steps = given.flatMap((one): Step[] => {
    const kept = list.find(({ sent }) => sent === one.sent);
    if (!kept) {
      return [{ state: 'new', given: one }];
    }
    return isSame(kept, one) ? [] : [{ state: 'changed', given: one }];
  });
  const key = createHash('sha256').update(JSON.stringify(steps)).digest('hex');
  return { steps, key, same: given.length - steps.length };
}

const countsOf = (steps: readonly Step[]) => ({
  new: steps.filter(({ state }) => state === 'new').length,
  changed: steps.filter(({ state }) => state === 'changed').length,
  gone: 0,
});

function check(text: string, list: readonly Kept[]): CalendarImportCheck {
  const { steps, key, same } = stepsOf(text, list);
  const items = steps.map(({ state, given: { sent: _sent, ...words } }) => ({ state, ...words }));
  const counts = { ...countsOf(steps), same, following: 0, hidden: 0 };
  return { key, counts, unclear: { count: 0, titles: [] }, items, leftOut: [] };
}

function save(text: string, list: Kept[], { seen, audience }: CalendarImportQuery): Answer {
  const { steps, key } = stepsOf(text, list);
  if (key !== seen) {
    return failure('conflict', [{ path: CALENDAR_CHANGED_SINCE, message: 'mock' }]);
  }
  for (const { given } of steps) {
    const kept = list.find(({ sent }) => sent === given.sent);
    if (kept) {
      Object.assign(kept, given, { revision: kept.revision + 1 });
    } else {
      list.push({
        ...given,
        id: randomUUID(),
        revision: 0,
        audience: audienceOf(audience ?? { kind: 'everyone' }),
      });
    }
  }
  return { status: 200, body: countsOf(steps) };
}

export const isCalendarImport = (path: string): boolean =>
  path === IMPORT || path === `${IMPORT}/check`;

export async function answerCalendarImport(
  req: IncomingMessage,
  list: Kept[],
  url: URL,
): Promise<Answer> {
  const text = await readText(req);
  if (!text.startsWith('BEGIN:VCALENDAR') || !text.trimEnd().endsWith('END:VCALENDAR')) {
    return wrong('file.not_calendar');
  }
  const asked = Object.fromEntries(url.searchParams);
  if (url.pathname !== IMPORT) {
    return CalendarImportCheckQuery.safeParse(asked).success
      ? { status: 200, body: check(text, list) }
      : wrong('query');
  }
  const query = CalendarImportQuery.safeParse(asked);
  return query.success ? save(text, list, query.data) : wrong('query');
}
