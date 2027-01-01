import {
  and,
  asc,
  desc,
  eq,
  gt,
  inArray,
  isNotNull,
  isNull,
  lt,
  or,
  type SQL,
  sql,
} from 'drizzle-orm';
import * as schema from '../schema.js';
import { type Database } from '../sign-in.js';
import { isNewestCorrection } from './grade-corrections/rows.js';
import { decisionOf, isNewestAnswer, scoreOf } from './hand-ins/rows.js';
import { currentAttempt } from './my-course.js';
import { attemptItemId, itemOfAttempt, reportedKind } from './played.js';
import { isBestTry, isOutOfTries } from './question-tries/rows.js';

const {
  attempts,
  cmi5Registrations,
  courseItems,
  courseModules,
  courses,
  enrolments,
  gradeCorrections,
  handIns,
  ltiEarlierResults,
  ltiLineItems,
  ltiResults,
  questionTries,
  scormAttempts,
} = schema;

/** What content reported about how well someone did, as it is kept. Only one kind is filled. */
export interface KeptResult {
  enrolmentId: string;
  /** Null for a course that is not made of modules. */
  item: { id: string; title: string } | null;
  completedAt: Date | null;
  scorm: Pick<typeof scormAttempts.$inferSelect, 'success' | 'scoreRaw' | 'scoreScaled'> | null;
  /** The registration, for the standards library to read. */
  cmi5: { record: unknown } | null;
  lti: Pick<
    typeof ltiResults.$inferSelect,
    'scoreGiven' | 'scoreMaximum' | 'activityProgress' | 'gradingProgress'
  > | null;
  /** The best try at a lesson of questions. */
  questions: Pick<typeof questionTries.$inferSelect, 'score' | 'passed'> | null;
  /** Whether a lesson of questions gives no more tries. */
  outOfTries: boolean;
  /** What a trainer or other learners gave for the work handed in. A trainer can still change it until they accept. */
  handIn: Pick<typeof handIns.$inferSelect, 'score' | 'decision'> | null;
  /** From 0 to 100: what a trainer made of it. It counts in the place of all the others. */
  corrected: number | null;
}

/** The course's own attempt, one for each item that was started, and those a renewal set aside. */
const playedAttempt = and(
  eq(attempts.enrolmentId, enrolments.id),
  or(isNotNull(attempts.itemId), currentAttempt, lt(attempts.number, 0)),
);

/** `this_round` leaves out what is from before someone began to renew their certificate. */
export type Rounds = 'all' | 'this_round';

/** What a tool gave in this attempt, for the line item it has now. */
const ofLine = (table: typeof ltiResults | typeof ltiEarlierResults): SQL | undefined =>
  and(eq(table.attemptId, attempts.id), eq(table.lineItemId, ltiLineItems.id));

const plays = (kind: 'scorm' | 'cmi5' | 'lti' | 'questions' | 'assignment'): SQL =>
  eq(reportedKind, kind);

const saidByTool = <T extends typeof ltiResults | typeof ltiEarlierResults>(table: T) => ({
  scoreGiven: table.scoreGiven as T['scoreGiven'],
  scoreMaximum: table.scoreMaximum as T['scoreMaximum'],
  activityProgress: table.activityProgress as T['activityProgress'],
  gradingProgress: table.gradingProgress as T['gradingProgress'],
});

const RESULT = {
  enrolmentId: enrolments.id,
  item: { id: courseItems.id, title: courseItems.title },
  completedAt: attempts.completedAt,
  scorm: {
    success: scormAttempts.success,
    scoreRaw: scormAttempts.scoreRaw,
    scoreScaled: scormAttempts.scoreScaled,
  },
  cmi5: { record: cmi5Registrations.record },
  lti: saidByTool(ltiResults),
  earlierLti: saidByTool(ltiEarlierResults),
  questions: { score: questionTries.score, passed: questionTries.passed },
  outOfTries: isOutOfTries(attempts.id),
  handIn: {
    score: scoreOf,
    decision: decisionOf,
  },
  corrected: gradeCorrections.score,
};

const reported = or(
  isNotNull(scormAttempts.attemptId),
  isNotNull(cmi5Registrations.id),
  isNotNull(ltiResults.lineItemId),
  isNotNull(ltiEarlierResults.lineItemId),
  isNotNull(questionTries.id),
  isNotNull(scoreOf),
  isNotNull(gradeCorrections.score),
);

const bestTry = and(
  eq(questionTries.attemptId, attempts.id),
  plays('questions'),
  isBestTry(attempts.id),
);

/** That of the lesson, or of the course that is the tool as a whole, for the tool it opens now. */
const currentLineItem = and(
  eq(ltiLineItems.toolId, sql`coalesce(${courseItems.ltiToolId}, ${courses.ltiToolId})`),
  or(
    eq(ltiLineItems.itemId, attemptItemId),
    and(isNull(attemptItemId), eq(ltiLineItems.courseId, courses.id)),
  ),
  plays('lti'),
);

const answeredWork = and(
  eq(handIns.attemptId, attempts.id),
  isNewestAnswer(attempts.id),
  plays('assignment'),
);

/** Of a lesson the course still has, whatever it plays. */
const ofLesson = and(
  eq(gradeCorrections.attemptId, attempts.id),
  isNewestCorrection,
  isNotNull(reportedKind),
);

/** Its fields are worked out, so they are read as an object of nulls where no work was answered. */
const ifAnswered = <T extends { decision: unknown }>(handIn: T | null): T | null =>
  handIn?.decision ? handIn : null;

/**
 * What the content of these enrolments reported, items in the order of their course. Whoever asks
 * has already checked that the enrolments may be read. Nothing of an item that was taken out, of
 * a tool the course no longer opens. Someone who renewed has one for each round of a lesson, the
 * newest first: whoever asks takes the first that has a score.
 */
export async function listKeptResults(
  db: Database,
  organisationId: string,
  enrolmentIds: readonly string[],
  rounds: Rounds = 'all',
): Promise<KeptResult[]> {
  if (enrolmentIds.length === 0) {
    return [];
  }
  const rows = await db
    .select(RESULT)
    .from(enrolments)
    .innerJoin(courses, eq(courses.id, enrolments.courseId))
    .innerJoin(attempts, playedAttempt)
    .leftJoin(courseItems, itemOfAttempt)
    .leftJoin(courseModules, eq(courseModules.id, courseItems.moduleId))
    .leftJoin(scormAttempts, and(eq(scormAttempts.attemptId, attempts.id), plays('scorm')))
    .leftJoin(cmi5Registrations, and(eq(cmi5Registrations.attemptId, attempts.id), plays('cmi5')))
    .leftJoin(questionTries, bestTry)
    .leftJoin(ltiLineItems, currentLineItem)
    .leftJoin(ltiResults, ofLine(ltiResults))
    .leftJoin(ltiEarlierResults, ofLine(ltiEarlierResults))
    .leftJoin(handIns, answeredWork)
    .leftJoin(gradeCorrections, ofLesson)
    .where(
      and(
        eq(enrolments.organisationId, organisationId),
        inArray(enrolments.id, [...enrolmentIds]),
        rounds === 'this_round' ? gt(attempts.number, 0) : undefined,
        reported,
      ),
    )
    .orderBy(asc(courseModules.position), asc(courseItems.position), desc(attempts.number));
  return rows.map(({ earlierLti, ...kept }) => ({
    ...kept,
    // A tool's next score replaced the one from before the renewal, of which a copy was kept.
    lti: kept.lti ?? earlierLti,
    handIn: ifAnswered(kept.handIn),
  }));
}
