import { LessonOpening, MAX_OPENS_AFTER_DAYS, USUAL_YEARS } from '@open-lms/contracts';

/** When a lesson or a module opens, as a draft has it. Null or left out: from the start. */
export type DraftOpening = LessonOpening | null | undefined;

export const OPENING_COPY = {
  label: 'Opens',
  day: 'Day and time',
  dayNeeded: 'Choose a day and a time.',
  dayWrong: `Use a day ${USUAL_YEARS}.`,
  days: 'Days after the start',
  daysExample: 'For example, 7',
  daysHint: 'Counted from the day each learner was enrolled.',
  daysWrong: `Use a whole number from 0 to ${MAX_OPENS_AFTER_DAYS}.`,
} as const;

export const WAYS = [
  { value: 'start', label: 'From the start' },
  { value: 'day', label: 'On a day' },
  { value: 'after', label: 'Some days after the start' },
] as const;
export type Way = (typeof WAYS)[number]['value'];

/** What the field holds while someone fills it in. */
export interface OpeningValues {
  way: Way;
  /** "2027-01-05T09:00" on the clock of whoever types it. */
  local: string;
  days: string;
}

const LOCAL_LENGTH = '2027-01-05T09:00'.length;

function localOf(iso: string): string {
  const date = new Date(iso);
  const shifted = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return shifted.toISOString().slice(0, LOCAL_LENGTH);
}

export function openingValues(opens: DraftOpening): OpeningValues {
  const empty = { way: 'start', local: '', days: '' } as const;
  if (!opens) {
    return empty;
  }
  return 'at' in opens
    ? { ...empty, way: 'day', local: localOf(opens.at) }
    : { ...empty, way: 'after', days: String(opens.afterDays) };
}

/** `opens` is only null where it takes one away. */
export type OpeningCheck = { ok: true; opens: DraftOpening } | { ok: false; error: string };

export const openingError = (check: OpeningCheck): { opens?: string } =>
  check.ok ? {} : { opens: check.error };

/** The same minute as before is no change, whatever its seconds were. */
function checkDay(local: string, was: DraftOpening): OpeningCheck {
  if (was && 'at' in was && localOf(was.at) === local) {
    return { ok: true, opens: was };
  }
  const date = new Date(local);
  if (Number.isNaN(date.getTime())) {
    return { ok: false, error: OPENING_COPY.dayNeeded };
  }
  const read = LessonOpening.safeParse({ at: date.toISOString() });
  return read.success
    ? { ok: true, opens: read.data }
    : { ok: false, error: OPENING_COPY.dayWrong };
}

/** What was typed. */
export function checkOpening(values: OpeningValues, was: DraftOpening): OpeningCheck {
  if (values.way === 'start') {
    return { ok: true, opens: was ? null : undefined };
  }
  if (values.way === 'after') {
    const days = values.days.trim();
    const read = LessonOpening.safeParse({ afterDays: days === '' ? undefined : Number(days) });
    return read.success
      ? { ok: true, opens: read.data }
      : { ok: false, error: OPENING_COPY.daysWrong };
  }
  return checkDay(values.local, was);
}

export const sameOpening = (one: DraftOpening, other: DraftOpening): boolean =>
  JSON.stringify(one ?? null) === JSON.stringify(other ?? null);

/** Of a lesson that opens so many days after each learner began. */
export const afterStart = (days: number): string =>
  `${days} ${days === 1 ? 'day' : 'days'} after the start`;
