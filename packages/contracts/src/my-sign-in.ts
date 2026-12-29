import { z } from 'zod';
import { InvitePasswordBody } from './invites.js';

/** A password or the authenticator can be changed for this long after a sign-in. */
export const FRESH_SIGN_IN_SECONDS = 300;

/** How the signed-in person signs in, for their own "Your account" card. Never about anyone else. */
export const MySignIn = z.object({
  password: z.object({
    /** Null: not known, as the account is looked after elsewhere. */
    set: z.boolean().nullable(),
    /** False when a school, a company or a directory looks after this account. */
    canChange: z.boolean(),
  }),
  /**
   * The code from an authenticator app, asked for after a password or an emailed code alike.
   * Where the install asks nobody for one (`REQUIRE_ADMIN_MFA` is off), it is there only while the
   * account still has an authenticator, to turn that off.
   */
  twoStep: z
    .object({
      /** Null: not known, as for the password. */
      on: z.boolean().nullable(),
      canTurnOn: z.boolean(),
      /** False where an authenticator is set up, but this install asks nobody for its code. */
      asked: z.literal(false).optional(),
      /** False when it is off already, or when this install requires it for the person's role. */
      canTurnOff: z.boolean(),
      /** An admin whose role waits for a code can see to it themselves: this step is next. */
      forAdmin: z.enum(['set_up', 'use']).optional(),
    })
    .optional(),
  /** There only while a Google account opens this account with "Continue with Google". */
  google: z.object({ since: z.iso.datetime() }).optional(),
  /** False: ask the person to sign in again before they change anything here. */
  fresh: z.boolean(),
});
export type MySignIn = z.infer<typeof MySignIn>;

/** Older clients do not send the timestamp from the link they confirmed. */
export const DisconnectGoogleQuery = z.object({ since: z.iso.datetime().optional() });

/**
 * The `path` of a detail beside `auth_unavailable`: the sign-in server went silent during the
 * change itself, so it may have been made. Without it, nothing was changed.
 */
export const CHANGE_CUT_OFF = 'change.cut_off';

/** The first password, or a new one. The old one is not asked for: a fresh sign-in is. */
export const MyPasswordBody = InvitePasswordBody;
export type MyPasswordBody = z.infer<typeof MyPasswordBody>;
