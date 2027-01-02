import { and, eq } from 'drizzle-orm';
import { type Transaction } from '../../audit.js';
import { attempts, courseItems, enrolments, pollAnswers, type PollJson } from '../../schema.js';
import { type Database } from '../../sign-in.js';
import { type AttemptState } from '../attempt-state.js';
import { holdCourse } from '../launch.js';
import { type CourseItemRow } from '../modules/values.js';
import { type AttemptOwner, type AttemptRefusal, completeByRule } from '../progress.js';
import { type MyPollState, pollStateOf } from './results.js';
import { countedBefore, countTogether } from './together.js';

export interface PollAnswer extends AttemptOwner {
  optionIds: readonly string[];
  /** What the learner was told about names before they answered. */
  withNames: boolean;
}

/**
 * `poll_changed`: the poll is another one now than the learner saw, in its answers or in whether
 * names are shown. `one_answer`: several were picked where one can be.
 */
export type PollRefusal = AttemptRefusal | 'poll_changed' | 'one_answer';

export type PollAnswerResult =
  { status: 'ok'; attempt: AttemptState; poll: MyPollState } | { status: PollRefusal };

/**
 * The item of the caller's attempt, and its course held so that no save changes the poll now. The
 * item is held too: two people who answer at once are counted one after the other.
 */
async function heldPoll(
  tx: Transaction,
  { organisationId, userId, attemptId }: AttemptOwner,
): Promise<CourseItemRow | 'not_found' | 'superseded' | 'wrong_rule'> {
  const [found] = await tx
    .select({ courseId: enrolments.courseId, itemId: attempts.itemId, number: attempts.number })
    .from(attempts)
    .innerJoin(enrolments, eq(enrolments.id, attempts.enrolmentId))
    .where(
      and(
        eq(attempts.id, attemptId),
        eq(attempts.organisationId, organisationId),
        eq(enrolments.userId, userId),
      ),
    );
  const course = found && (await holdCourse(tx, { organisationId, courseId: found.courseId }));
  if (!course) {
    return 'not_found';
  }
  // Of the round before a renewal, which nothing changes any more.
  if (found.number < 0) {
    return 'superseded';
  }
  if (!found.itemId) {
    return 'wrong_rule';
  }
  const [item] = await tx
    .select()
    .from(courseItems)
    .where(eq(courseItems.id, found.itemId))
    .for('no key update');
  return item?.poll ? item : 'wrong_rule';
}

function whyNot(poll: PollJson, answer: PollAnswer): PollRefusal | undefined {
  const known = new Set(poll.options.map(({ id }) => id));
  if (poll.withNames !== answer.withNames || !answer.optionIds.every((id) => known.has(id))) {
    return 'poll_changed';
  }
  return !poll.many && answer.optionIds.length > 1 ? 'one_answer' : undefined;
}

/**
 * Keeps what the person picked in a poll, in place of what they picked before, and completes the
 * lesson the first time. Neither a log nor the audit log gets what it was.
 */
export const answerPoll = (db: Database, answer: PollAnswer): Promise<PollAnswerResult> =>
  db.transaction(async (tx): Promise<PollAnswerResult> => {
    const item = await heldPoll(tx, answer);
    if (typeof item === 'string') {
      return { status: item };
    }
    const poll = item.poll as PollJson;
    const refused = whyNot(poll, answer);
    if (refused) {
      return { status: refused };
    }
    const completed = await completeByRule(tx, answer, 'on_answer');
    if (completed.status !== 'ok') {
      return completed;
    }
    const { organisationId, attemptId } = answer;
    // In one order, so that the same picks are never taken for a change.
    const optionIds = [...answer.optionIds].sort();
    await tx
      .insert(pollAnswers)
      .values({
        attemptId,
        organisationId,
        optionIds,
        countedOptionIds: countedBefore(item, attemptId),
      })
      .onConflictDoUpdate({ target: pollAnswers.attemptId, set: { optionIds } });
    if (!poll.withNames) {
      await countTogether(tx, item);
    }
    return {
      status: 'ok',
      attempt: completed.attempt,
      poll: await pollStateOf(tx, item, poll, attemptId),
    };
  });
