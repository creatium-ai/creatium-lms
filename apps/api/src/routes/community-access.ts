import { COMMUNITY_POST_CLOSED, type Permission } from '@open-lms/contracts';
import { type CommunityWriteResult, type Database, getCommunitySettings } from '@open-lms/db';
import { type Principal } from '../auth/principal.js';
import { ApiError } from '../errors.js';

/** Who pins, closes and removes in the space of the whole company: whoever may change its settings. */
export const RUNS_COMPANY = 'platform.manage' satisfies Permission;
export const moderatesCompany = ({ permissions }: Principal): boolean =>
  permissions.includes(RUNS_COMPANY);

/** One answer for every reason, so nobody learns that there is a post they can't read. */
export const noSuchPost = () => new ApiError('not_found', 'There is no such post');
export const tooManyPosts = () =>
  new ApiError('too_many_requests', 'You did this many times. Try again later.');

/** While an admin has Community off, nothing of it is there, also not what was written before. */
export async function requireCommunity(db: Database, { organisationId }: Principal): Promise<void> {
  if (!(await getCommunitySettings(db, organisationId)).enabled) {
    throw new ApiError('not_found', 'Community is off for your company');
  }
}

const CLOSED = 'This post is closed for new replies';
const REFUSED: Readonly<Record<Exclude<CommunityWriteResult, 'written'>, () => ApiError>> = {
  not_found: noSuchPost,
  limit: tooManyPosts,
  used_id: () => new ApiError('conflict', 'This was sent before, with other words'),
  closed: () =>
    new ApiError('conflict', CLOSED, [{ path: COMMUNITY_POST_CLOSED, message: CLOSED }]),
};

export function writtenOr(outcome: CommunityWriteResult, id: string): { id: string } {
  if (outcome !== 'written') {
    throw REFUSED[outcome]();
  }
  return { id };
}
