import { and, desc, eq, type SQL, sql } from 'drizzle-orm';
import { type attempts, questionTries, type QuestionSet } from '../../schema.js';
import { type Database } from '../../sign-in.js';
import { stillOpen } from '../access.js';
import { isOpen } from '../items/opening.js';
import { isShown } from '../items/shown.js';
import { type AttemptOwner, type AttemptRefusal } from '../progress.js';
import { rowsOf } from '../raw.js';

export type QuestionTryRow = typeof questionTries.$inferSelect;

/** Every try of one attempt, the newest first. */
export const triesOf = (
  db: Database,
  { organisationId, attemptId }: AttemptOwner,
): Promise<QuestionTryRow[]> =>
  db
    .select()
    .from(questionTries)
    .where(
      and(eq(questionTries.organisationId, organisationId), eq(questionTries.attemptId, attemptId)),
    )
    .orderBy(desc(questionTries.number));

const ofAttempt = (attemptId: SQL | typeof attempts.id) => sql`t.attempt_id = ${attemptId}
  and t.score is not null`;

/** The try whose score is the lesson's: one that passed, or else the best. */
export const isBestTry = (attemptId: SQL | typeof attempts.id): SQL => sql`question_tries.number = (
  select t.number from question_tries t where ${ofAttempt(attemptId)}
  order by t.passed desc, t.score desc, t.number limit 1)`;

/** Whether the learner used every try that the lesson `course_items` gives. */
export const isOutOfTries = (attemptId: SQL | typeof attempts.id): SQL<boolean> => sql<boolean>`
  coalesce((select count(*) from question_tries t where ${ofAttempt(attemptId)})
    >= (course_items.question_set->>'tries')::int, false)`;

/** Why a try cannot be begun or read. `not_questions`: the lesson asks no questions. */
export type QuestionsRefusal =
  | Exclude<AttemptRefusal, 'superseded' | 'changed' | 'wrong_rule'>
  | 'opens_after'
  | 'not_questions';

export interface Standing {
  enrolmentId: string;
  set: QuestionSet;
  done: boolean;
  /** A renewal set it aside: to read, and not to add to. */
  past: boolean;
}

interface Found extends Omit<Standing, 'set'> {
  removed: boolean;
  published: boolean;
  open: boolean;
  there: boolean;
  /** Its date has come. */
  due: boolean;
  set: string | null;
}

/** The first thing that is in the way, in the order every way into a course asks. */
function refusalOf(found: Found): QuestionsRefusal | undefined {
  const order: [boolean, QuestionsRefusal][] = [
    [found.removed, 'not_enrolled'],
    [!found.published, 'not_published'],
    [!found.open, 'access_ended'],
    [!found.there, 'item_not_found'],
    // What is finished or set aside stays to read when its author moves the date.
    [!found.due && !found.done && !found.past, 'opens_after'],
    [found.set === null, 'not_questions'],
  ];
  return order.find(([refused]) => refused)?.[1];
}

/** The caller's own attempt at a lesson of questions. Anyone else's is as if it did not exist. */
export async function standingOf(
  db: Database,
  owner: AttemptOwner,
): Promise<Standing | QuestionsRefusal> {
  const [found] = await rowsOf<Found>(
    db,
    sql`select e.id::text as "enrolmentId", e.removed_at is not null as "removed",
               c.published and c.deleted_at is null as "published", ${stillOpen()} as "open",
               ${isShown()} as "there", ${isOpen()} as "due", i.question_set::text as "set",
               a.completed_at is not null as "done", a.past_item_id is not null as "past"
        from attempts a
        join enrolments e on e.id = a.enrolment_id
        join courses c on c.id = e.course_id
        join course_items i on i.id = coalesce(a.item_id, a.past_item_id)
        where a.id = ${owner.attemptId} and a.organisation_id = ${owner.organisationId}
          and e.user_id = ${owner.userId}`,
  );
  if (!found) {
    return 'not_found';
  }
  const { enrolmentId, done, past } = found;
  return (
    refusalOf(found) ?? { enrolmentId, done, past, set: JSON.parse(found.set ?? '') as QuestionSet }
  );
}
