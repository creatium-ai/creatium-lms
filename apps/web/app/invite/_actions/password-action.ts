'use server';

import { joinInvite, type PasswordResult } from './create-password';

// A server action, so Next.js checks that a call comes from this site before it runs, and the
// password travels in the body of a POST. Both arguments are read again as untrusted input.
export async function joinInviteAction(token: unknown, typed: unknown): Promise<PasswordResult> {
  return joinInvite(token, typed);
}
