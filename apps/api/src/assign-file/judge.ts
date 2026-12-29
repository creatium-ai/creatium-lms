import {
  type AssignFileNote,
  type AssignFileOutcome,
  type AssignFileReason,
} from '@open-lms/contracts';
import { type CourseName, type HeldCourse, type PersonHere } from '@open-lms/db';
import { type DayPlace } from './days.js';
import { daysOf, daysRefused, endKept, instantOf, type Days } from './line-days.js';
import { type AssignLine } from './lines.js';

export type Found = { person: PersonHere; course: CourseName };

/** A line, and what could be found for it before its days and what they have are looked at. */
export interface Placed {
  line: AssignLine;
  person?: PersonHere;
  course?: CourseName;
  /** Why it cannot be used, when it is known already. */
  reason?: AssignFileReason;
}

/** `due` and `ends` are what is saved: null for none, and where theirs stay. */
export interface Judged extends Placed, Days {
  outcome: AssignFileOutcome;
  otherLine?: number;
  /** The due date that counts in place of `due`, when a rule or a learning path has an earlier one. */
  earlierDue: string | null;
  notes: AssignFileNote[];
}

/** What the lines are held against. */
export interface Known {
  heldOf: (found: Found) => HeldCourse | undefined;
  dayPlace: DayPlace;
  now: Date;
}

function outcomeOf(held: HeldCourse | undefined): AssignFileOutcome {
  if (!held) {
    return 'new';
  }
  if (held.removed) {
    return 'returns';
  }
  return held.byHand ? 'existing' : 'also';
}

/** Whether a cell says something else than what they have. One that nobody can read does too. */
const differs = (typed: string, day: string | null, has: Date | null): boolean =>
  typed !== '' && (day === null || instantOf(day)?.getTime() !== has?.getTime());

/** Whether the file has another day than one that stays. */
function keepsDays({ typed }: AssignLine, held: HeldCourse | undefined, asked: Days): boolean {
  const kept = endKept(held);
  const otherEnd = differs(typed.ends, asked.ends, kept);
  if (held && outcomeOf(held) === 'existing') {
    return differs(typed.due, asked.due, held.dueAt) || otherEnd;
  }
  return kept !== null && otherEnd;
}

/** The earliest due date counts, and saving does not change the one of a rule or a path. */
function earlierDue(held: HeldCourse | undefined, due: string | null): string | null {
  const given = held && !held.removed ? held.givenDueAt : null;
  const day = given?.toISOString().slice(0, 'YYYY-MM-DD'.length);
  return due !== null && day !== undefined && day < due ? day : null;
}

function notesOf(
  { line, person, course }: Placed & Found,
  held: HeldCourse | undefined,
  { asked, now }: { asked: Days; now: Date },
): AssignFileNote[] {
  const kept = endKept(held);
  const said: [AssignFileNote, boolean][] = [
    ['not_published', !course.published],
    ['not_signed_in', person.status === 'invited'],
    ['keeps_days', keepsDays(line, held, asked)],
    ['access_ended', kept !== null && kept <= now],
    ['completed', held !== undefined && held.removed && held.completed],
  ];
  return said.flatMap(([note, holds]) => (holds ? [note] : []));
}

const refused = (placed: Placed, reason: AssignFileReason, otherLine?: number): Judged => ({
  ...placed,
  outcome: 'refused',
  reason,
  otherLine,
  due: null,
  ends: null,
  earlierDue: null,
  notes: [],
});

/** What becomes of a line whose person and course are found. */
function judge(placed: Placed & Found, known: Known): Judged {
  const held = known.heldOf(placed);
  const outcome = outcomeOf(held);
  // Nothing is written for what they have, so days that passed since it was given do not matter.
  const reason = outcome === 'existing' ? undefined : daysRefused(placed.line, held, known);
  if (reason) {
    return refused(placed, reason);
  }
  const asked = daysOf(placed.line, known.dayPlace);
  const due = outcome === 'existing' ? null : asked.due;
  return {
    ...{ ...placed, outcome, due },
    ends: outcome === 'existing' || endKept(held) ? null : asked.ends,
    earlierDue: earlierDue(held, due),
    notes: notesOf(placed, held, { asked, now: known.now }),
  };
}

const isFound = (placed: Placed): placed is Placed & Found =>
  placed.reason === undefined && placed.person !== undefined && placed.course !== undefined;

/** What becomes of each line. The first good line for a person and a course is the one that counts. */
export function judgeAll(placed: readonly Placed[], known: Known): Judged[] {
  const seen = new Map<string, number>();
  return placed.map((one) => {
    if (!isFound(one)) {
      return refused(one, one.reason ?? 'unknown_person');
    }
    const key = `${one.person.id} ${one.course.id}`;
    const before = seen.get(key);
    if (before !== undefined) {
      return refused(one, 'duplicate', before);
    }
    const judged = judge(one, known);
    if (judged.outcome !== 'refused') {
      seen.set(key, one.line.line);
    }
    return judged;
  });
}
