import {
  CALENDAR_EVENT_LIMITS as MAX,
  NewCalendarEventBody,
  type CalendarAudience,
} from '@open-lms/contracts';
import { endAfter } from '../../../../_ui/event-time';
import { WRONG } from '../_copy';
import type { Chosen, EventDraft } from './draft';
import { isLocal, momentOf } from './zones';

/** From the top of the form down: the first that is wrong takes the focus. */
export const FIELDS = [
  ...(['title', 'starts', 'ends', 'first', 'last'] as const),
  ...(['who', 'chosen', 'course', 'place', 'link', 'note'] as const),
];
export type Field = (typeof FIELDS)[number];
export type DraftErrors = Partial<Record<Field, string>>;

interface Times {
  startsAt: string;
  endsAt: string;
}
type Checked<T> = { ok: true; value: T } | { ok: false; errors: DraftErrors };
const wrong = (errors: DraftErrors) => ({ ok: false, errors }) as const;

const DAY_MS = 24 * 60 * 60 * 1000;

/** `end` is the field that is wrong when it lasts too long. */
function notTooLong(times: Times, end: 'ends' | 'last'): Checked<Times> {
  const lasts = Date.parse(times.endsAt) - Date.parse(times.startsAt);
  return lasts > MAX.days * DAY_MS ? wrong({ [end]: WRONG.long }) : { ok: true, value: times };
}

function daysOf({ first, last }: EventDraft): Checked<Times> {
  if (first === '') {
    return wrong({ first: WRONG.starts });
  }
  if (last < first) {
    return wrong({ last: WRONG.ends });
  }
  return notTooLong({ startsAt: new Date(first).toISOString(), endsAt: endAfter(last) }, 'last');
}

function timesOf({ starts, ends, zone }: EventDraft): Checked<Times> {
  const [startsAt, endsAt] = [momentOf(starts, zone), momentOf(ends, zone)];
  if (startsAt === null) {
    return wrong({ starts: isLocal(starts) ? WRONG.skipped : WRONG.starts });
  }
  if (endsAt === null) {
    return wrong({ ends: isLocal(ends) ? WRONG.skipped : WRONG.ends });
  }
  return endsAt <= startsAt
    ? wrong({ ends: WRONG.ends })
    : notTooLong({ startsAt, endsAt }, 'ends');
}

const SHAPE = NewCalendarEventBody.shape;
const WORDS = ['title', 'place', 'link', 'note'] as const;

function wordsOf({ title, place, link, note }: EventDraft) {
  const value = {
    title: title.trim(),
    place: place.trim() || null,
    link: link.trim() || null,
    note: note.trim() || null,
  };
  const bad = WORDS.filter((name) => !SHAPE[name].safeParse(value[name]).success);
  return { value, errors: Object.fromEntries(bad.map((name) => [name, WRONG[name]])) };
}

const idsOf = (chosen: readonly Chosen[], kind: Chosen['kind']): string[] =>
  chosen.filter((one) => one.kind === kind).map(({ id }) => id);

type Choice = Pick<EventDraft, 'who' | 'chosen' | 'course'>;
/** `who` is null while nothing is chosen. */
export type AudienceDraft = Omit<Choice, 'who'> & { who: Choice['who'] | null };
export type AudienceChange = Partial<Choice>;
export function audienceOf({ who, chosen, course }: AudienceDraft): Checked<CalendarAudience> {
  if (who === null) {
    return wrong({ who: WRONG.who });
  }
  if (who === 'everyone') {
    return { ok: true, value: { kind: who } };
  }
  if (who === 'course') {
    return course
      ? { ok: true, value: { kind: who, courseId: course.id } }
      : wrong({ course: WRONG.course });
  }
  if (chosen.length === 0 || chosen.length > MAX.chosen) {
    return wrong({ chosen: chosen.length === 0 ? WRONG.chosen : WRONG.tooMany });
  }
  const ids = { groupIds: idsOf(chosen, 'group'), unitIds: idsOf(chosen, 'unit') };
  return { ok: true, value: { kind: who, ...ids } };
}

const errorsOf = (checked: Checked<unknown>): DraftErrors => (checked.ok ? {} : checked.errors);

/** The event as it is sent, or everything that is wrong with it at once. */
export function checkDraft(draft: EventDraft): Checked<Omit<NewCalendarEventBody, 'id'>> {
  const { allDay, zone: timeZone } = draft;
  const times = allDay ? daysOf(draft) : timesOf(draft);
  const words = wordsOf(draft);
  const audience = audienceOf(draft);
  const errors = { ...words.errors, ...errorsOf(times), ...errorsOf(audience) };
  if (!times.ok || !audience.ok || Object.keys(errors).length > 0) {
    return wrong(errors);
  }
  const value = { ...words.value, allDay, ...times.value, timeZone, audience: audience.value };
  return { ok: true, value };
}
