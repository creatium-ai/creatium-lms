import { endOfDay, type AssignFileReason } from '@open-lms/contracts';
import { type HeldCourse } from '@open-lms/db';
import { readDay, type DayPlace, type ReadDay } from './days.js';
import { type AssignLine } from './lines.js';

export interface Days {
  due: string | null;
  ends: string | null;
}

/** The last moment of a day, or null for none. */
export const instantOf = (day: string | null): Date | null =>
  day ? new Date(endOfDay(day)) : null;

const readCell = (cell: string, dayPlace: DayPlace): ReadDay | null =>
  cell === '' ? null : readDay(cell, dayPlace);
const dayIn = (read: ReadDay | null): string | null =>
  typeof read === 'object' ? (read?.day ?? null) : null;

/** The days a line gives. Null for an empty cell, and for one that cannot be read. */
export const daysOf = ({ typed }: AssignLine, dayPlace: DayPlace): Days => ({
  due: dayIn(readCell(typed.due, dayPlace)),
  ends: dayIn(readCell(typed.ends, dayPlace)),
});

/** The end that stays: the one they have, unless the course was taken from them. */
export const endKept = (held: HeldCourse | undefined): Date | null =>
  held && !held.removed ? held.endsAt : null;

function unreadable({ typed }: AssignLine, dayPlace: DayPlace): AssignFileReason | undefined {
  const [due, ends] = [readCell(typed.due, dayPlace), readCell(typed.ends, dayPlace)];
  if (due === 'bad') {
    return 'bad_due';
  }
  if (ends === 'bad') {
    return 'bad_end';
  }
  return due === 'unclear' || ends === 'unclear' ? 'unclear_date' : undefined;
}

const isOver = (at: Date | null, now: Date): boolean => at !== null && at <= now;

/** Why the days of a line cannot be saved. */
export function daysRefused(
  line: AssignLine,
  held: HeldCourse | undefined,
  { dayPlace, now }: { dayPlace: DayPlace; now: Date },
): AssignFileReason | undefined {
  const { due, ends } = daysOf(line, dayPlace);
  const [dueAt, asked, kept] = [instantOf(due), instantOf(ends), endKept(held)];
  if (isOver(dueAt, now)) {
    return 'due_passed';
  }
  if (!kept && isOver(asked, now)) {
    return 'end_passed';
  }
  const endsAt = kept ?? asked;
  const isAfter = dueAt !== null && endsAt !== null && dueAt > endsAt;
  return unreadable(line, dayPlace) ?? (isAfter ? 'due_after_end' : undefined);
}
