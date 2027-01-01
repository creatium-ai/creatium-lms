import { isAttemptInCourse, type Database } from '@open-lms/db';
import { type Principal } from '../auth/principal.js';
import { ApiError } from '../errors.js';

interface OwnAttempt {
  organisationId: string;
  userId: string;
  attemptId: string;
}

/**
 * The attempt as the signed-in person's own. For somebody who came from another LMS it also has to
 * be of the one course they came for: the address names no course, so `keepToCourse` cannot tell.
 */
export async function ownAttempt(
  db: Database,
  { id: userId, organisationId, onlyCourse }: Principal,
  attemptId: string,
): Promise<OwnAttempt> {
  const mine = { organisationId, userId, attemptId };
  if (onlyCourse !== undefined && !(await isAttemptInCourse(db, mine, onlyCourse))) {
    throw new ApiError('not_found', 'There is nothing of yours at this address');
  }
  return mine;
}
