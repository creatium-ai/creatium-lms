import { permissionsOf, ROLES } from '@open-lms/contracts';
import { myMessageState, type Database } from '@open-lms/db';
import { type Principal } from '../auth/principal.js';
import { ApiError } from '../errors.js';

/** The roles that may change courses: whoever runs a course holds one of them. */
export const RUNS_COURSES = ROLES.filter((role) =>
  permissionsOf([role]).includes('courses.manage'),
);

/** One answer for every reason, so nobody learns that they were blocked or that someone is here. */
export const noSuchPerson = () =>
  new ApiError('not_found', 'There is nobody like this you can write to');
export const noSuchConversation = () => new ApiError('not_found', 'There is no such conversation');

/** While an admin has messages off, nothing of them is there, also not what was written before. */
export async function requireMessages(db: Database, principal: Principal) {
  const state = await myMessageState(db, principal);
  if (!state.enabled) {
    throw new ApiError('not_found', 'Messages are off for your company');
  }
  return state;
}
