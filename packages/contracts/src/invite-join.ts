import { z } from 'zod';
import { InvitePasswordBody } from './invites.js';
import { MyNameBody } from './people.js';

/**
 * What the page behind an invite link sends to let the person in. Each part may be left out:
 * without a password they sign in with a code sent to their email, and without a name the LMS
 * makes one from their address.
 */
export const InviteJoinBody = z.strictObject({
  name: MyNameBody.shape.displayName.optional(),
  password: InvitePasswordBody.shape.password.optional(),
});
export type InviteJoinBody = z.infer<typeof InviteJoinBody>;
