import {
  CALENDAR_CHANGED_SINCE,
  CALENDAR_EVENT_LIMITS,
  CALENDAR_IMPORT_LIMITS,
  CALENDAR_MEDIA_TYPE,
  CalendarImportCheck,
  CalendarImportCheckQuery,
  CalendarImportDone,
  CalendarImportQuery,
} from '@open-lms/contracts';
import {
  checkCalendarImport,
  importCalendarEvents,
  type CalendarEventRefused,
  type Database,
  type ImportPlan,
} from '@open-lms/db';
import { fileFault } from '../calendar/import/fault.js';
import { readCalendarFile, type ReadFile } from '../calendar/import/read-file.js';
import { ApiError } from '../errors.js';
import { type RawBody } from '../http/raw-body.js';
import { type Api } from '../http/route.js';
import { actorOf } from '../people/answer.js';
import { readUpload } from '../people/import/body.js';
import { EVENT_RIGHTS, eventRefusal, FOR_ALL, withTimes } from './calendar-events.js';

const IMPORT = '/calendar-events/import';
const { coming: limit } = CALENDAR_EVENT_LIMITS;
const { named } = CALENDAR_IMPORT_LIMITS;

/** Calendar apps write UTF-8, as RFC 5545 asks. Anything else is no calendar file. */
function textOf(bytes: Buffer): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    throw fileFault('file.not_calendar', 'This is not a calendar file');
  }
}

async function fileOf(raw: RawBody, ownZone: string): Promise<ReadFile> {
  const bytes = await readUpload(raw, CALENDAR_IMPORT_LIMITS.bytes);
  return readCalendarFile(textOf(bytes), { ownZone, now: new Date() });
}

function planOr(outcome: { ok: true; plan: ImportPlan } | CalendarEventRefused): ImportPlan {
  if (outcome.ok) {
    return outcome.plan;
  }
  if (outcome.refused === 'changed') {
    const message = 'The calendar was changed since the file was checked. Check it again';
    throw new ApiError('conflict', message, [{ path: CALENDAR_CHANGED_SINCE, message }]);
  }
  throw eventRefusal(outcome.refused);
}

/**
 * Adding and changing events from an .ics file, in two steps that take the same file: what it would
 * do, and doing it. Nothing in the file is opened or asked for on the internet.
 */
export function registerCalendarImportRoutes(api: Api, db: () => Database): void {
  api.route({
    method: 'post',
    path: `${IMPORT}/check`,
    access: FOR_ALL,
    query: CalendarImportCheckQuery,
    rawBody: CALENDAR_MEDIA_TYPE,
    response: CalendarImportCheck,
    errors: ['payload_too_large', 'conflict'],
    handler: async ({ principal: { organisationId }, query: { timeZone }, raw }) => {
      const { leftOut, ...file } = await fileOf(raw, timeZone);
      const plan = planOr(await checkCalendarImport(db(), organisationId, file, limit));
      const items = plan.steps.map(({ state, event }) => ({ state, ...withTimes(event) }));
      const unclear = { count: plan.unclear.length, titles: plan.unclear.slice(0, named) };
      return { key: plan.key, counts: plan.counts, unclear, items, leftOut };
    },
  });

  api.route({
    method: 'post',
    path: IMPORT,
    access: FOR_ALL,
    query: CalendarImportQuery,
    rawBody: CALENDAR_MEDIA_TYPE,
    response: CalendarImportDone,
    errors: ['payload_too_large', 'conflict'],
    handler: async ({ principal, requestId, query: { timeZone, audience, seen }, raw }) => {
      const file = await fileOf(raw, timeZone);
      const actor = actorOf(principal, requestId);
      const asked = { file, audience, seen, limit };
      return planOr(await importCalendarEvents(db(), actor, EVENT_RIGHTS, asked)).counts;
    },
  });
}
