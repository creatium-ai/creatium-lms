import { and, asc, desc, eq, inArray, isNotNull, isNull, lt, or, type SQL, sql } from 'drizzle-orm';
import * as schema from '../schema.js';
import { type Database } from '../sign-in.js';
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
}

/** The course's own attempt, one for each item that was started, and those a renewal set aside. */
const playedAttempt = and(
  eq(attempts.enrolmentId, enrolments.id),
  or(isNotNull(attempts.itemId), currentAttempt, lt(attempts.number, 0)),
);

const plays = (kind: 'scorm' | 'cmi5' | 'lti' | 'questions'): SQL => eq(reportedKind, kind);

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
};

const reported = or(
  isNotNull(scormAttempts.attemptId),
  isNotNull(cmi5Registrations.id),
  isNotNull(ltiResults.lineItemId),
  isNotNull(ltiEarlierResults.lineItemId),
  isNotNull(questionTries.id),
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
    .leftJoin(
      ltiResults,
      and(eq(ltiResults.attemptId, attempts.id), eq(ltiResults.lineItemId, ltiLineItems.id)),
    )
    .leftJoin(
      ltiEarlierResults,
      and(
        eq(ltiEarlierResults.attemptId, attempts.id),
        eq(ltiEarlierResults.lineItemId, ltiLineItems.id),
      ),
    )
    .where(
      and(
        eq(enrolments.organisationId, organisationId),
        inArray(enrolments.id, [...enrolmentIds]),
        reported,
      ),
    )
    .orderBy(asc(courseModules.position), asc(courseItems.position), desc(attempts.number));
  // A tool's next score replaced the one from before the renewal, of which a copy was kept.
  return rows.map(({ earlierLti, ...kept }) => ({ ...kept, lti: kept.lti ?? earlierLti }));
}
