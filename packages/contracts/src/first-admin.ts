import { z } from 'zod';
import { type ErrorCode } from './api.js';
import { NO_INVISIBLE_CHARACTERS } from './groups.js';
import { INVITE_LIMITS } from './invites.js';
import { NewPersonBody } from './people.js';

export const FIRST_ADMIN_LIMITS = { name: 80, code: 200 } as const;

/**
 * `open`: a new install, and whoever opens it may create the first admin's account. `closed`: it
 * waited too long. A restart of the API opens it again. `done`: someone has the account, for good.
 */
export const FirstAdminState = z.enum(['open', 'closed', 'done']);
export type FirstAdminState = z.infer<typeof FirstAdminState>;

export const FirstAdminResponse = z.object({ state: FirstAdminState });
export type FirstAdminResponse = z.infer<typeof FirstAdminResponse>;

const Name = z
  .string()
  .trim()
  .min(1)
  .max(FIRST_ADMIN_LIMITS.name)
  .regex(/^[^\p{Cc}]*$/u, 'Control characters are not allowed')
  .regex(NO_INVISIBLE_CHARACTERS, 'Invisible characters are not allowed');

/** The password is taken as typed, spaces and all. The sign-in server's rules come on top. */
export const FirstAdminBody = z.strictObject({
  firstName: Name,
  lastName: Name,
  email: NewPersonBody.shape.email,
  password: z.string().min(INVITE_LIMITS.passwordMin).max(INVITE_LIMITS.passwordMax),
  /** From the link the install printed. Only an install with `FIRST_ADMIN_CODE` asks for it. */
  code: z.string().max(FIRST_ADMIN_LIMITS.code).optional(),
});
export type FirstAdminBody = z.infer<typeof FirstAdminBody>;

/**
 * Besides input that is not valid: `conflict` when it is `closed` or `done`, which reading the
 * state again tells apart, `forbidden` without the install's code, `too_many_requests` and
 * `auth_unavailable` when trying later helps.
 */
export const FIRST_ADMIN_ERRORS = [
  'conflict',
  'forbidden',
  'too_many_requests',
  'auth_unavailable',
] as const satisfies readonly ErrorCode[];
