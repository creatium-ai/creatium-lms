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
  /** The code from an authenticator app, asked for after a password or an emailed code alike. */
  twoStep: z.object({
    /** Null: not known, as for the password. */
    on: z.boolean().nullable(),
    canTurnOn: z.boolean(),
    /** False when it is off already, or when this install requires it for the person's role. */
    canTurnOff: z.boolean(),
    /** An admin whose role waits for a code can see to it themselves: this step is next. */
    forAdmin: z.enum(['set_up', 'use']).optional(),
  }),
  /** False: ask the person to sign in again before they change anything here. */
  fresh: z.boolean(),
});
export type MySignIn = z.infer<typeof MySignIn>;

/** The first password, or a new one. The old one is not asked for: a fresh sign-in is. */
export const MyPasswordBody = InvitePasswordBody;
export type MyPasswordBody = z.infer<typeof MyPasswordBody>;
