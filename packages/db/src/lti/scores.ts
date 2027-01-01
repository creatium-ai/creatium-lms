import { sql } from 'drizzle-orm';
import { type Transaction } from '../audit.js';
import { enrolmentOfAttempt, holdAccess, stillOpen } from '../courses/access.js';
import { saveContentResult } from '../courses/content-result.js';
import { type LearningEvent, type OnLearned } from '../courses/events.js';
import { FIRST_COMPLETION, holdAttempt } from '../courses/items/total.js';
import { type Database } from '../sign-in.js';
import { setAssessmentLevels } from './assessment-levels.js';
import { rowsIn } from './launches.js';
import { LIVE_LINE_ITEMS, type ToolScope } from './line-items.js';

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export interface ScoreRecord {
  lineItemId: string;
  /** The person's id for this tool, as the score names them. */
  subject: string;
  scoreGiven: number | null;
  scoreMaximum: number | null;
  comment: string | null;
  /** ISO 8601 as the tool wrote it, compared by Postgres at microsecond precision. */
  timestamp: string;
  activityProgress: string;
  gradingProgress: string;
  completed: boolean;
}

/**
 * `stale`: a score as new or newer is already kept, or it is of work from before a renewal of the
 * certificate. AGS says to ignore it, not to fail.
 */
export type ScoreRecordResult =
  'recorded' | 'stale' | 'no_line_item' | 'unknown_person' | 'not_enrolled';

interface Learner {
  userId: string;
  attemptId: string;
  /** Whether that is an attempt at a lesson, which moves the course's own on. */
  isLesson: boolean;
}

interface LearnerRow {
  userId: string | null;
  attemptId: string | null;
  isLesson: boolean;
  /** Whether they take the course again, so a score without an attempt is of the time before. */
  renews: boolean;
}

// The course or lesson must still launch this tool, and the learner be active with a standing
// enrolment; their current attempt at it takes the score.
async function learnerOf(
  tx: Transaction,
  scope: ToolScope,
  record: ScoreRecord,
): Promise<Learner | Exclude<ScoreRecordResult, 'recorded'>> {
  const subject = UUID.test(record.subject) ? record.subject : null;
  const [row] = await rowsIn<LearnerRow>(
    tx,
    sql`select li.item_id is not null as "isLesson", s.user_id::text as "userId",
          (select a.id::text from enrolments e join attempts a on a.enrolment_id = e.id
           join users u on u.id = e.user_id and u.status = 'active'
           where e.course_id = li.course_id and e.user_id = s.user_id and e.removed_at is null
             and ${stillOpen()}
            and a.item_id is not distinct from li.item_id and a.number > 0
           order by a.number desc limit 1) as "attemptId",
          exists (select 1 from enrolments e join course_renewals r on r.enrolment_id = e.id
           join users u on u.id = e.user_id and u.status = 'active'
           where e.course_id = li.course_id and e.user_id = s.user_id and e.removed_at is null
             and ${stillOpen()} and r.finished_at is null) as "renews"
        from ${LIVE_LINE_ITEMS} li
        left join lti_subjects s on s.tool_id = li.tool_id and s.subject = ${subject}::uuid
        where li.id = ${record.lineItemId} and li.tool_id = ${scope.toolId}
          and li.organisation_id = ${scope.organisationId}`,
  );
  if (!row) {
    return 'no_line_item';
  }
  const { userId, attemptId, isLesson, renews } = row;
  if (userId === null) {
    return 'unknown_person';
  }
  if (attemptId === null) {
    return renews ? 'stale' : 'not_enrolled';
  }
  return { userId, attemptId, isLesson };
}

type Found = Awaited<ReturnType<typeof learnerOf>>;

/**
 * Asked again and held, as the score is written by later statements. The attempt is held first, as
 * every writer does, a lesson's after the course's own. Then it is looked up again: while this
 * waited, a save may have taken the lesson out, or a renewal may have set the attempt aside.
 */
async function heldLearner(tx: Transaction, scope: ToolScope, record: ScoreRecord): Promise<Found> {
  const found = await learnerOf(tx, scope, record);
  if (typeof found === 'string') {
    return found;
  }
  const attemptId = sql`${found.attemptId}::uuid`;
  await holdAttempt(tx, attemptId);
  if (!(await holdAccess(tx, enrolmentOfAttempt(attemptId)))) {
    return 'not_enrolled';
  }
  return learnerOf(tx, scope, record);
}

/**
 * Whether the score is of work from before a renewal of the certificate. A score names no launch,
 * so its time tells: earlier than the first launch of this in the round that runs now.
 */
async function isOfEarlierRound(
  tx: Transaction,
  { attemptId }: Learner,
  { timestamp }: ScoreRecord,
): Promise<boolean> {
  const [found] = await rowsIn<{ earlier: boolean }>(
    tx,
    sql`select a.started_at > ${timestamp}::timestamptz and exists (
          select 1 from course_renewals r where r.enrolment_id = a.enrolment_id) as "earlier"
        from attempts a where a.id = ${attemptId}`,
  );
  return found.earlier;
}

async function keepIfNewer(
  tx: Transaction,
  scope: ToolScope,
  record: ScoreRecord,
  learner: Learner,
): Promise<boolean> {
  const kept = await rowsIn<{ kept: boolean }>(
    tx,
    sql`insert into lti_results (line_item_id, user_id, organisation_id, attempt_id, score_given,
          score_maximum, comment, activity_progress, grading_progress, scored_at)
        values (${record.lineItemId}, ${learner.userId}, ${scope.organisationId},
          ${learner.attemptId}, ${record.scoreGiven}, ${record.scoreMaximum}, ${record.comment},
          ${record.activityProgress}, ${record.gradingProgress}, ${record.timestamp}::timestamptz)
        on conflict (line_item_id, user_id) do update set
          attempt_id = excluded.attempt_id, score_given = excluded.score_given,
          score_maximum = excluded.score_maximum, comment = excluded.comment,
          activity_progress = excluded.activity_progress,
          grading_progress = excluded.grading_progress, scored_at = excluded.scored_at,
          updated_at = now()
        where excluded.scored_at > lti_results.scored_at
        returning true as "kept"`,
  );
  return kept.length > 0;
}

/**
 * The course's own attempt follows from that of its lesson, as for what a package says. A score
 * can be a teacher's, days later, so it does not say that the learner was here: a launch does.
 */
async function moveLesson(
  tx: Transaction,
  attemptId: string,
  completed: boolean,
): Promise<LearningEvent[]> {
  const said = { completed, progress: null, totalTimeSeconds: 0 };
  return (await saveContentResult(tx, attemptId, said, 'trainer'))?.events ?? [];
}

// Progress only goes up and a completion is set once, as for every other kind of course.
async function moveCourse(
  tx: Transaction,
  attemptId: string,
  completed: boolean,
): Promise<LearningEvent[]> {
  const finished = await rowsIn<Pick<LearningEvent, 'organisationId' | 'userId' | 'courseId'>>(
    tx,
    sql`with changed as (
      update attempts set
        progress = case when ${completed} then 1 else progress end,
        completed_at = case when ${completed} then coalesce(completed_at, now()) else completed_at end
      where id = ${attemptId}
      returning enrolment_id, item_id, completed_at),
    ${FIRST_COMPLETION}
    select e.organisation_id::text as "organisationId", e.user_id::text as "userId",
      e.course_id::text as "courseId"
    from first_completion join enrolments e on e.id = first_completion.id`,
  );
  return finished.map((who) => ({ type: 'course_completed', ...who, attemptId }));
}

/** Keeps the latest score of a person and moves their attempt by it, in one transaction. */
export async function recordLtiScore(
  db: Database,
  scope: ToolScope,
  record: ScoreRecord,
  onLearned?: OnLearned,
): Promise<ScoreRecordResult> {
  let events: LearningEvent[] = [];
  const result = await db.transaction(async (tx) => {
    const learner = await heldLearner(tx, scope, record);
    if (typeof learner === 'string') {
      return learner;
    }
    if (
      (await isOfEarlierRound(tx, learner, record)) ||
      !(await keepIfNewer(tx, scope, record, learner))
    ) {
      return 'stale';
    }
    if (learner.isLesson) {
      await setAssessmentLevels(tx, scope, record, learner.userId);
    }
    const move = learner.isLesson ? moveLesson : moveCourse;
    events = await move(tx, learner.attemptId, record.completed);
    return 'recorded';
  });
  if (events.length > 0) {
    await onLearned?.(events);
  }
  return result;
}
