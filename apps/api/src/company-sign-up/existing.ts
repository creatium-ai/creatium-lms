import { type CheckCompanySignUpResponse } from '@open-lms/contracts';
import { type Log } from '../http/request-context.js';
import { AccountsFault } from '../sign-in-accounts/fault.js';
import { type SignUp } from './service.js';

type Existing = Extract<CheckCompanySignUpResponse, { existing: true }>;

interface RightCode {
  email: string;
  known: boolean;
  guessed: boolean;
}

/** Only our own fault names what went wrong. Any other error could hold an address. */
const lookupFailed = (log: Log, err: unknown): undefined => {
  const why = err instanceof AccountsFault ? err.message : 'unexpected error';
  log({ level: 'warn', msg: 'company sign-up: the account could not be looked up', why });
};

interface Found {
  /** The account, when nobody but the person decides how it signs in. */
  signInId?: string;
  answer: Existing;
}

async function accountOf(
  { accounts, password }: Pick<SignUp, 'accounts' | 'password'>,
  email: string,
  log: Log,
): Promise<Found> {
  const byPassword = await password.isRequired();
  const found = await accounts.passFor?.(email).catch((err: unknown) => lookupFailed(log, err));
  if (!found) {
    return { answer: { existing: true } };
  }
  const { signInId, signInPass } = found;
  if (byPassword || !signInPass) {
    return { signInId, answer: { existing: true } };
  }
  log({ level: 'info', msg: 'company sign-up: sign-in pass given for a right code', signInId });
  return { signInId, answer: { existing: true, signInPass } };
}

/**
 * What someone with an account gets for a right code: a way in. Undefined for
 * someone new. Call it only after the code was right, as the answer says that the account exists.
 *
 * The pass is for installs whose sign-in page takes an emailed code as well. Without one the person
 * goes to that page with their email filled in. So does someone whose code may be a guess: that page
 * has its own limits and lock.
 */
export async function existingSignIn(
  setup: Pick<SignUp, 'accounts' | 'password'>,
  { email, known, guessed }: RightCode,
  log: Log,
): Promise<Found | undefined> {
  // With no answer they go on as someone new. The confirmation asks again before making anything.
  const has =
    known ||
    (await setup.accounts.canSignIn(email).catch((err: unknown) => lookupFailed(log, err)));
  if (!has) {
    return undefined;
  }
  return guessed ? { answer: { existing: true } } : accountOf(setup, email, log);
}
