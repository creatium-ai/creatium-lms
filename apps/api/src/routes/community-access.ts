import { COMMUNITY_POST_CLOSED, type Permission } from '@open-lms/contracts';
import {
  communityCourse,
  type CommunityMe,
  type CommunityWriteResult,
  type Database,
  getCommunitySettings,
  type SpaceRules,
} from '@open-lms/db';
import { type Principal } from '../auth/principal.js';
import { ApiError } from '../errors.js';
import { refusalOf } from '../people/answer.js';
import { peoplePolicy } from '../people/policy.js';

/** Who pins, closes and removes in the space of the whole company: whoever may change its settings. */
export const RUNS_COMPANY = 'platform.manage' satisfies Permission;
/** The same for the space of a course: whoever may change the course. */
export const RUNS_COURSES = 'courses.manage' satisfies Permission;
const companyRule = peoplePolicy(RUNS_COMPANY);
export const courseRule = peoplePolicy(RUNS_COURSES);

/** Whoever asks, as the posts know them. */
export const communityMe = ({ organisationId, id, permissions }: Principal): CommunityMe => ({
  ...{ organisationId, id, courseRule },
  runsCourses: permissions.includes(RUNS_COURSES),
});

/** One answer for a course without a space, and for one that the person can't open. */
export async function courseOf(db: Database, me: CommunityMe, courseId: string) {
  const course = await communityCourse(db, me, courseId);
  if (!course) {
    throw new ApiError('not_found', 'There is no such discussion');
  }
  return course;
}

export const moderates = ({ permissions }: Principal, course: unknown): boolean =>
  permissions.includes(course ? RUNS_COURSES : RUNS_COMPANY);

/** Which spaces this sign-in runs. A role that waits for its code is not in the permissions. */
export const spacesOf = (principal: Principal): SpaceRules => ({
  company: moderates(principal, null) ? companyRule : undefined,
  courses: moderates(principal, 'any') ? courseRule : undefined,
});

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

/** Why a switch stays as it was. */
export const SWITCH_REFUSED = {
  not_allowed: () => refusalOf('not_allowed'),
  conflict: () => new ApiError('conflict', 'Somebody else changed this. Reload and try again.'),
};
