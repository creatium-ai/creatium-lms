import { type CheckCompanySignUpResponse } from '@open-lms/contracts';
import { type SignUp } from './service.js';

type Existing = Extract<CheckCompanySignUpResponse, { existing: true }>;

/**
 * What someone with an account gets for a right code: a way in, and nothing new. Undefined for
 * someone new. Call it only after the code was right, as the answer says that the account exists.
 *
 * The pass is for installs whose sign-in page takes an emailed code as well. Whenever there is
 * none, or the sign-in server is silent, the person goes to that page with their email filled in.
 * So they do when too many codes were tried for the email (`trusted`): that page has its own lock.
 */
export async function existingSignIn(
  { accounts, password }: Pick<SignUp, 'accounts' | 'password'>,
  { email, known, trusted }: { email: string; known: boolean; trusted: boolean },
): Promise<Existing | undefined> {
  // With no answer they go on as someone new. The confirmation asks again before making anything.
  if (!known && !(await accounts.canSignIn(email).catch(() => false))) {
    return undefined;
  }
  if (!trusted) {
    return { existing: true };
  }
  const signInPass = await password
    .mayBeSkipped()
    .then(() => accounts.passFor?.(email))
    .catch(() => undefined);
  return { existing: true, ...(signInPass ? { signInPass } : {}) };
}
