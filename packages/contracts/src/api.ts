import { z } from 'zod';
import { Permission, UnitPermission } from './access.js';

export const ERROR_CODES = [
  'unauthenticated',
  /** Signed in, but too long ago for this change. Send the person through sign-in, then retry. */
  'sign_in_again',
  'forbidden',
  'not_registered',
  'email_not_verified',
  'deactivated',
  'company_closed',
  /** The page was made for another of this account's LMSs. Reload it; nothing was changed. */
  'company_changed',
  /** The invite is not for this account, where one account opens one LMS. */
  'invite_not_accepted',
  'company_people_limit',
  'company_storage_limit',
  'company_categories_limit',
  'not_found',
  'validation_failed',
  'bad_json',
  'payload_too_large',
  'query_too_broad',
  'conflict',
  /** The rule would lead back to its own course. `details` names the courses in order. */
  'course_circle',
  'modules_changed',
  'page_changed',
  /** An item was given other content while an upload to replace it came in. Nothing was replaced. */
  'item_changed',
  'job_changed',
  'module_full',
  'course_full',
  'item_not_openable',
  'library_item_unavailable',
  'notice_outdated',
  'not_enrolled',
  'course_not_published',
  /** Its lessons open in order, and one before this lesson is not completed yet. */
  'opens_after',
  /** The day the person's access to the course ends has passed. Nothing of it opens or saves. */
  'access_ended',
  'launch_superseded',
  'precondition_failed',
  'package_refused',
  'content_unavailable',
  /** The company of another LMS is about to take the place of this empty one. */
  'move_finishing',
  /** The same, but the old LMS has not answered for a while, or somebody has to look at the move. */
  'move_waiting',
  /** Storage does not have a file of the company, or not all of it. Asking again is no use. */
  'file_missing',
  'too_many_requests',
  'launch_unavailable',
  'storage_unavailable',
  'unsupported_file',
  'unsupported_video',
  'video_unreadable',
  'playback_expired',
  'auth_unavailable',
  'provider_unavailable',
  'lti_unavailable',
  'internal',
] as const;
export const ErrorCode = z.enum(ERROR_CODES);
export type ErrorCode = z.infer<typeof ErrorCode>;

export const MOVE_FINISHING_MESSAGE = 'A move is finishing. Try again in a minute.';
export const MOVE_WAITING_MESSAGE =
  'A move is waiting for the old LMS to answer. If that is gone for good, whoever runs this server can open your LMS here.';

/** In the message about a full storage. The admin pages have the way to those courses after it. */
export const DELETED_COURSES_COUNT =
  'Deleted courses and lessons count until they are gone for good.';

const people = (count: number): string => `${count} ${count === 1 ? 'person' : 'people'}`;
const LIMITS = {
  people: { size: people, next: 'Ask the person who runs this LMS.' },
  storage: {
    size: (limit: number) => `${limit} MB of storage`,
    next: `${DELETED_COURSES_COUNT} For more space, ask the person who runs this LMS.`,
  },
  categories: {
    size: (limit: number) => `${limit} course categories`,
    // In its own words: what counts for storage is not only courses.
    next: 'Deleted courses count until they are gone for good. Choose a category that is there.',
  },
} as const;
export type CompanyLimitKind = keyof typeof LIMITS;

export function companyLimitMessage(
  kind: CompanyLimitKind,
  limit: number,
  refused?: number,
): string {
  const { size, next } = LIMITS[kind];
  const count = refused ? ` ${people(refused)} did not fit.` : '';
  return `This LMS has a limit of ${size(limit)}.${count} ${next}`;
}

export const ErrorDetail = z.object({
  path: z.string(),
  message: z.string(),
  /** The line of an uploaded file it is about; the first line is 1. */
  line: z.int().min(1).optional(),
  /** The column of an uploaded file it is about; the first one is 1. */
  column: z.int().min(1).optional(),
});
export type ErrorDetail = z.infer<typeof ErrorDetail>;

/** The one shape every failed request answers with. */
export const ErrorBody = z.object({
  error: z.object({
    code: ErrorCode,
    message: z.string(),
    details: z.array(ErrorDetail).optional(),
    limit: z.int().positive().optional(),
    refused: z.int().positive().optional(),
    requestId: z.string(),
  }),
});
export type ErrorBody = z.infer<typeof ErrorBody>;

/** A role the person holds over one unit and everything below it, with what it gives there. */
export const UnitRoleHeld = z.object({
  orgUnitId: z.guid(),
  role: z.string(),
  permissions: z.array(UnitPermission),
});
export type UnitRoleHeld = z.infer<typeof UnitRoleHeld>;

export const AdminNeedsCode = z.enum(['local', 'school']);
export type AdminNeedsCode = z.infer<typeof AdminNeedsCode>;

export const MeResponse = z.object({
  id: z.guid(),
  organisationId: z.guid(),
  email: z.string(),
  displayName: z.string().nullable(),
  roles: z.array(z.string()),
  permissions: z.array(Permission),
  /** Left out when the person holds no role over a unit. `permissions` above never includes these. */
  unitRoles: z.array(UnitRoleHeld).optional(),
  /**
   * Set when a role that needs a one-time code is left out of `roles` because this sign-in did not
   * prove one: `school` for a sign-in through a school's or company's own page, else `local`.
   */
  adminNeedsCode: AdminNeedsCode.optional(),
  /**
   * Only for an AI assistant. Set when a role from a sign-in group is left out of `roles` and
   * `unitRoles`: the person did not sign in and open this LMS in a browser in the last 24 hours, or
   * nobody can tell.
   */
  rolesNeedSignIn: z.literal(true).optional(),
  /** Set when the account has, or may make, more than this one LMS. The menu then shows them. */
  manyLms: z.literal(true).optional(),
  /** Set when the company lists a published course, even if the person already joined it. */
  hasCatalog: z.literal(true).optional(),
  /** Set while the company has Community on. */
  hasCommunity: z.literal(true).optional(),
  /** The catalog check failed. Ask for the list on the Courses page. */
  catalogCheckFailed: z.literal(true).optional(),
  /** Set for somebody who came from another LMS: the one course they can open. */
  onlyCourse: z.guid().optional(),
});
export type MeResponse = z.infer<typeof MeResponse>;
