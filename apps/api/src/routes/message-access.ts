import { NO_LONGER_GIVEN, permissionsOf, ROLES, type Permission } from '@open-lms/contracts';
import { myMessageState, type CourseRoles, type Database } from '@open-lms/db';
import { type Principal } from '../auth/principal.js';
import { ApiError } from '../errors.js';

/** The caller's own messages, and one conversation of theirs. */
export const MINE = '/me/messages';
export const ONE = `${MINE}/:id`;

const giving = (permission: Permission) =>
  ROLES.filter((role) => permissionsOf([role]).includes(permission));

/** Whoever runs a course holds one of these. */
const CHANGES_COURSES = giving('courses.manage');
/** The auditor only reads, so that role never lets anybody begin. */
const SEES_PROGRESS = giving('progress.read').filter((role) => role !== NO_LONGER_GIVEN);

/** A role that waits for a one-time code is not in the principal, and counts for nothing here. */
export const courseRoles = ({ roles }: Principal): CourseRoles => ({
  change: CHANGES_COURSES,
  progress: SEES_PROGRESS.filter((role) => roles.includes(role)),
});

/** One answer for every reason, so nobody learns that they were blocked or that someone is here. */
export const noSuchPerson = () =>
  new ApiError('not_found', 'There is nobody like this you can write to');
export const noSuchConversation = () => new ApiError('not_found', 'There is no such conversation');
export const tooManyMessages = () =>
  new ApiError('too_many_requests', 'You sent many messages. Try again later.');

/** While an admin has messages off, nothing of them is there, also not what was written before. */
export async function requireMessages(db: Database, principal: Principal) {
  const state = await myMessageState(db, principal);
  if (!state.enabled) {
    throw new ApiError('not_found', 'Messages are off for your company');
  }
  return state;
}
