import { and, asc, eq, inArray, isNotNull, isNull, or, type SQL, sql } from 'drizzle-orm';
import * as schema from '../schema.js';
import { type Database } from '../sign-in.js';
import { currentAttempt } from './my-course.js';
import { itemOfAttempt, playedKind } from './played.js';

const {
  attempts,
  cmi5Registrations,
  courseItems,
  courseModules,
  courses,
  enrolments,
  ltiLineItems,
  ltiResults,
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
  /** From 0 to 1, as the server of a coach, roleplay or assessment signed it. */
  signedScore: number | null;
}

const plays = (kind: 'scorm' | 'cmi5' | 'lti'): SQL => eq(playedKind, kind);

// Of the latest launch that has one, and only of what the course opens now, as for every other kind.
const signedScore = sql<number | null>`(
  select s.score from signed_launches s
  where s.attempt_id = ${attempts.id} and s.score is not null
    and ${playedKind} in ('link', 'coach', 'roleplay')
    and s.content_url = case when ${attempts.itemId} is null then ${courses.contentUrl}
      else ${courseItems.contentUrl} end
    and s.launch_target_id is not distinct from
      case when ${attempts.itemId} is null then ${courses.launchTargetId}
        else ${courseItems.launchTargetId} end
  order by s.opened_at desc, s.launch_id
  limit 1)`;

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
  lti: {
    scoreGiven: ltiResults.scoreGiven,
    scoreMaximum: ltiResults.scoreMaximum,
    activityProgress: ltiResults.activityProgress,
    gradingProgress: ltiResults.gradingProgress,
  },
  signedScore,
};

const reported = or(
  isNotNull(scormAttempts.attemptId),
  isNotNull(cmi5Registrations.id),
  isNotNull(ltiResults.lineItemId),
  isNotNull(signedScore),
);

/** The course's own attempt, and one for each of its items that was started. */
const playedAttempt = and(
  eq(attempts.enrolmentId, enrolments.id),
  or(isNotNull(attempts.itemId), currentAttempt),
);

/** That of the lesson, or of the course that is the tool as a whole, for the tool it opens now. */
const currentLineItem = and(
  eq(ltiLineItems.toolId, sql`coalesce(${courseItems.ltiToolId}, ${courses.ltiToolId})`),
  or(
    eq(ltiLineItems.itemId, attempts.itemId),
    and(isNull(attempts.itemId), eq(ltiLineItems.courseId, courses.id)),
  ),
  plays('lti'),
);

/**
 * What the content of these enrolments reported, items in the order of their course. Whoever asks
 * has already checked that the enrolments may be read. Nothing of an item that was taken out, of
 * an earlier attempt, or of a tool the course no longer opens.
 */
export async function listKeptResults(
  db: Database,
  organisationId: string,
  enrolmentIds: readonly string[],
): Promise<KeptResult[]> {
  if (enrolmentIds.length === 0) {
    return [];
  }
  return db
    .select(RESULT)
    .from(enrolments)
    .innerJoin(courses, eq(courses.id, enrolments.courseId))
    .innerJoin(attempts, playedAttempt)
    .leftJoin(courseItems, itemOfAttempt)
    .leftJoin(courseModules, eq(courseModules.id, courseItems.moduleId))
    .leftJoin(scormAttempts, and(eq(scormAttempts.attemptId, attempts.id), plays('scorm')))
    .leftJoin(cmi5Registrations, and(eq(cmi5Registrations.attemptId, attempts.id), plays('cmi5')))
    .leftJoin(ltiLineItems, currentLineItem)
    .leftJoin(
      ltiResults,
      and(eq(ltiResults.attemptId, attempts.id), eq(ltiResults.lineItemId, ltiLineItems.id)),
    )
    .where(
      and(
        eq(enrolments.organisationId, organisationId),
        inArray(enrolments.id, [...enrolmentIds]),
        reported,
      ),
    )
    .orderBy(asc(courseModules.position), asc(courseItems.position));
}
