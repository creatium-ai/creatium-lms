import {
  LessonOpening,
  MAX_OPENS_AFTER_DAYS,
  ShownOpensFor,
  USUAL_YEARS,
} from '@open-lms/contracts';
import { z } from 'zod';
import { whenOf, whenValues, wrongIn, type WhenValues } from './conditions';
import { bareOf, peopleOf, peopleValues, wrongWho, type PeopleValues } from './people';

const people = { people: ShownOpensFor.optional() };
const [At, AfterDays, When] = LessonOpening.options;

/** When a lesson or a module opens and for whom, in one. The API has the two apart. */
export const KeptOpening = z.union([
  At.extend(people),
  AfterDays.extend(people),
  When.extend(people),
  z.strictObject({ when: z.undefined().optional(), people: ShownOpensFor }),
]);

/** As a draft has it. Null or left out: from the start, for everyone. */
export type DraftOpening = z.infer<typeof KeptOpening> | null | undefined;

/** What the API tells about it, as a draft has it. */
export const draftOpening = (
  opens: LessonOpening | undefined,
  opensFor: ShownOpensFor | undefined,
): { opens?: NonNullable<DraftOpening> } => {
  if (!opensFor) {
    return opens ? { opens } : {};
  }
  return { opens: { ...opens, people: opensFor } };
};

/** When it opens, without for whom. */
export function datesOf(opens: DraftOpening): LessonOpening | null {
  const { people: _people, ...dates } = opens ?? {};
  return Object.keys(dates).length > 0 ? (dates as LessonOpening) : null;
}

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
  /** What comes before it, besides. */
  when: WhenValues;
  people: PeopleValues;
}

const LOCAL_LENGTH = '2027-01-05T09:00'.length;

function localOf(iso: string): string {
  const date = new Date(iso);
  const shifted = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return shifted.toISOString().slice(0, LOCAL_LENGTH);
}

export function openingValues(opens: DraftOpening): OpeningValues {
  const rest = { when: whenValues(opens?.when), people: peopleValues(opens?.people) };
  const empty = { local: '', days: '', ...rest };
  if (opens && 'at' in opens) {
    return { ...empty, way: 'day', local: localOf(opens.at) };
  }
  return opens && 'afterDays' in opens
    ? { ...empty, way: 'after', days: String(opens.afterDays) }
    : { ...empty, way: 'start' };
}

/** `opens` is only null where it takes one away. */
export type OpeningCheck = { ok: true; opens: DraftOpening } | { ok: false; error: string };

export const openingError = (check: OpeningCheck): { opens?: string } =>
  check.ok ? {} : { opens: check.error };

/** The same minute as before is no change, whatever its seconds were. */
function checkDay(local: string, was: DraftOpening): OpeningCheck {
  if (was && 'at' in was && localOf(was.at) === local) {
    return { ok: true, opens: { at: was.at } };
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

/** The date as typed. */
function checkDate(values: OpeningValues, was: DraftOpening): OpeningCheck {
  if (values.way === 'start') {
    return { ok: true, opens: undefined };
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

/** Whether the date is what has to be put right first. */
export const isDateWrong = (values: OpeningValues): boolean => !checkDate(values, null).ok;

/** Whether the lessons before it are what has to be put right first. */
export const isWhenWrong = ({ when }: OpeningValues): boolean => when.rows.some(wrongIn);

/** What was typed: a date, what comes before it, and for whom. Each of them can be left out. */
export function checkOpening(values: OpeningValues, was: DraftOpening): OpeningCheck {
  const date = checkDate(values, was);
  if (!date.ok) {
    return date;
  }
  const { rows } = values.people;
  const error = [...values.when.rows.map(wrongIn), ...rows.map(wrongWho)].find(Boolean);
  if (error) {
    return { ok: false, error };
  }
  const when = whenOf(values.when);
  const whom = peopleOf(values.people);
  const opens = { ...date.opens, ...(when && { when }), ...(whom && { people: whom }) };
  if (Object.keys(opens).length > 0) {
    return { ok: true, opens: opens as DraftOpening };
  }
  return { ok: true, opens: was ? null : undefined };
}

export const sameDates = (one: DraftOpening, other: DraftOpening): boolean =>
  JSON.stringify(datesOf(one)) === JSON.stringify(datesOf(other));

/** Another name of the same group or field is no change. */
export const samePeople = (one: DraftOpening, other: DraftOpening): boolean =>
  JSON.stringify(bareOf(one?.people)) === JSON.stringify(bareOf(other?.people));

export const sameOpening = (one: DraftOpening, other: DraftOpening): boolean =>
  sameDates(one, other) && samePeople(one, other);

/** Of a lesson that opens so many days after each learner began. */
export const afterStart = (days: number): string =>
  `${days} ${days === 1 ? 'day' : 'days'} after the start`;
