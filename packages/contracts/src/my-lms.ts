import { z } from 'zod';
import { BrandLook, PictureBody } from './brand.js';
import { CompanySlug } from './company-sign-in.js';
import { CompanySignUpBody } from './company-sign-up.js';

/**
 * What a browser's request says about companies. Neither is proof of anything: the API checks
 * both against the account's own memberships on every request.
 */
export const COMPANY_HEADERS = {
  /** The LMS this browser last opened. A hint, used only when the account belongs to it. */
  open: 'x-lms-company',
  /** The LMS the page was made for. Refused as `company_changed` when it is another one. */
  page: 'x-lms-page-company',
  /** Sent with `GET /me` right after sign-in: the invite link the person came in by. */
  invite: 'x-lms-invite',
} as const;

/** One LMS the signed-in account belongs to, as its own person there. */
export const MyLms = z.object({
  id: z.guid(),
  name: z.string(),
  slug: z.string().nullable(),
  /** The version of its logo. Null: it has none. */
  logo: z.string().nullable(),
  /** Roles across the whole LMS. None here and none below: a learner. */
  roles: z.array(z.string()),
  /** Roles over one team or place in it. */
  unitRoles: z.array(z.string()),
  /** The one this request was answered for. */
  open: z.boolean(),
});
export type MyLms = z.infer<typeof MyLms>;

export const MyLmsList = z.object({
  items: z.array(MyLms),
  /** Whether this account may make another one here. */
  canCreate: z.boolean(),
  /** Why not, where the person can be told: only admins may, or they made as many as they can. */
  whyNot: z.enum(['not_admin', 'limit']).optional(),
  /** Set when every account here has one LMS only, so there is never another to make or open. */
  oneEach: z.literal(true).optional(),
});
export type MyLmsList = z.infer<typeof MyLmsList>;

/** The email is not asked for: the sign-in has proven it. */
export const NewLmsBody = z.strictObject({
  name: CompanySignUpBody.shape.name,
  slug: CompanySlug,
  /** Left out, the new LMS has the standard colors. */
  look: BrandLook.optional(),
  logo: PictureBody.optional(),
});
export type NewLmsBody = z.input<typeof NewLmsBody>;

export const NewLmsResponse = z.object({ id: z.guid() });
export type NewLmsResponse = z.infer<typeof NewLmsResponse>;
