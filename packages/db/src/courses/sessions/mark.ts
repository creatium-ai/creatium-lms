import { and, asc, eq, inArray, isNull, ne, sql } from 'drizzle-orm';
import { type AuditActor, recordAudit, type Transaction } from '../../audit.js';
import { lockRules } from '../../enrolment-rules/due.js';
import { attempts, enrolments, sessionSignUps } from '../../schema.js';
import { type Database } from '../../sign-in.js';
import { type LearningEvent } from '../events.js';
import { complete, reopen } from './completion.js';
import { onDate, type OfDate, type PersonOnDate, toBeMarked } from './for-trainers.js';
import { type AttendanceMark, holdDate } from './rows.js';

/** So that one press holds a bounded number of people. A second press marks the next ones. */
const AT_ONCE = 500;

export interface Marking extends OfDate {
  /** Left out: everyone with a place whom nobody has marked yet. */
  signUpId?: string;
  /** Null takes the mark back. */
  mark: AttendanceMark | null;
}

/** `too_early`: it starts later than in an hour, or was canceled. `own`: nobody marks themselves. */
export type MarkingResult =
  | { status: 'saved'; marked: number; events: LearningEvent[] }
  | { status: 'not_found' | 'too_early' | 'own' };

const HOLD = 'no key update';

/** In the order of every writer: the courses' own attempts, those at the lesson, the enrolments. */
async function holdPeople(tx: Transaction, people: readonly PersonOnDate[]): Promise<void> {
  const of = people.map(({ enrolmentId }) => enrolmentId);
  const { id, enrolmentId, itemId } = attempts;
  const own = and(inArray(enrolmentId, of), isNull(itemId));
  await tx.select({ id }).from(attempts).where(own).orderBy(asc(id)).for(HOLD);
  const atLesson = inArray(
    id,
    people.map(({ signUp }) => signUp.attemptId),
  );
  await tx.select({ id }).from(attempts).where(atLesson).orderBy(asc(id)).for(HOLD);
  await tx
    .select({ id: enrolments.id })
    .from(enrolments)
    .where(inArray(enrolments.id, of))
    .orderBy(asc(enrolments.id))
    .for(HOLD);
}

async function markOne(
  tx: Transaction,
  actor: AuditActor,
  person: PersonOnDate,
  { courseId, mark }: Marking,
): Promise<LearningEvent[]> {
  const { signUp, learner } = person;
  if (signUp.mark === 'present') {
    await reopen(tx, person);
  }
  await tx
    .update(sessionSignUps)
    .set({
      mark,
      markedAt: mark === null ? null : sql`now()`,
      markedBy: mark === null ? null : actor.id,
      lessonDoneAt: null,
      courseDoneAt: null,
    })
    .where(eq(sessionSignUps.id, signUp.id));
  await recordAudit(tx, actor, {
    action: 'enrolment.attendance_marked',
    targetId: learner.id,
    details: { courseId, mark: mark ?? 'none' },
  });
  return mark === 'present' ? complete(tx, person) : [];
}

function whyNot(
  people: readonly PersonOnDate[],
  { signUpId }: Marking,
  by: string | null,
): 'not_found' | 'too_early' | 'own' | undefined {
  if (signUpId === undefined) {
    return people.some(({ canMark }) => !canMark) ? 'too_early' : undefined;
  }
  const [person] = people as readonly (PersonOnDate | undefined)[];
  if (!person) {
    return 'not_found';
  }
  if (person.learner.id === by) {
    return 'own';
  }
  return person.canMark ? undefined : 'too_early';
}

const find = (tx: Transaction, marking: Marking, by: string | null) =>
  onDate(
    tx,
    marking,
    and(
      toBeMarked(marking.signUpId),
      marking.signUpId === undefined && by !== null ? ne(enrolments.userId, by) : undefined,
    ),
  )
    .orderBy(asc(sessionSignUps.signedUpAt), asc(sessionSignUps.id))
    .limit(AT_ONCE);

/**
 * Says who was there. Present completes the lesson, and a mark that is changed takes back only the
 * completion it gave. Who may be marked is asked again once everything is held.
 */
export const markAttendance = (
  db: Database,
  actor: AuditActor,
  marking: Marking,
): Promise<MarkingResult> =>
  db.transaction(async (tx) => {
    const { scope, courseId, dateId, mark } = marking;
    // First of all: taking a completion back can take the next course back.
    await lockRules(tx, actor.organisationId);
    const early = await find(tx, marking, actor.id);
    const refused = whyNot(early, marking, actor.id);
    if (refused) {
      return { status: refused };
    }
    if (early.length > 0) {
      await holdPeople(tx, early);
    }
    if (!(await holdDate(tx, { organisationId: scope.organisationId, courseId, dateId }))) {
      return { status: 'not_found' };
    }
    const held = new Set(early.map(({ signUp }) => signUp.id));
    const people = (await find(tx, marking, actor.id)).filter(({ signUp }) => held.has(signUp.id));
    const late = whyNot(people, marking, actor.id);
    if (late) {
      return { status: late };
    }
    const events: LearningEvent[] = [];
    const changing = people.filter(({ canMark, signUp }) => canMark && signUp.mark !== mark);
    for (const person of changing) {
      events.push(...(await markOne(tx, actor, person, marking)));
    }
    return { status: 'saved', marked: changing.length, events };
  });
