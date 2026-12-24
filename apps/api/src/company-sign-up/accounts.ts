import { ApiError } from '../errors.js';
import { FIRST_ADMIN_ROLE } from '../first-admin.js';
import {
  secondStepFor,
  type FirstPassword,
  type InvitedPerson,
  type IssueSignInPass,
  type PasswordChosen,
  type SignInAccounts,
} from '../invites/accounts.js';
import { passwordRefused, signInServerDown } from '../invites/refusals.js';
import { nameFrom } from './name.js';

export type AdminAccounts = SignInAccounts & {
  firstPassword: FirstPassword;
  canSignIn(email: string): Promise<boolean>;
};

export const invalidCode = () =>
  new ApiError('validation_failed', 'Request a new code or try again.', [
    { path: 'body.code', message: 'The code is incorrect or has expired.' },
  ]);

async function firstPasswordFor(
  accounts: AdminAccounts,
  person: InvitedPerson,
  password: string,
): Promise<PasswordChosen> {
  const { firstPassword } = accounts;
  const state = await firstPassword.stateOf(person);
  if (state === 'ready') {
    return { ok: false, refused: 'ready' };
  }
  const created = state === 'none' ? await accounts.ensureFor(person) : undefined;
  try {
    return await (created ?? firstPassword).choose(person, password);
  } catch {
    // The sign-in server may have set the password and lost the reply. Read back before
    // rolling back the local identity, without ever sending a second password.
    if ((await firstPassword.stateOf(person)) === 'ready') {
      return { ok: true };
    }
    throw signInServerDown();
  }
}

async function withoutPassword({ byCode }: AdminAccounts, person: InvitedPerson) {
  if (!byCode) {
    throw passwordRefused();
  }
  return byCode.open(person);
}

/**
 * Check before making an account. The invite adapter checks again before setting a password.
 * Without a password the person signs in with an emailed code.
 */
export async function provisionAdmin(
  accounts: AdminAccounts,
  admin: Omit<InvitedPerson, 'secondStep' | 'name'>,
  password: string | undefined,
): Promise<IssueSignInPass | undefined> {
  const person: InvitedPerson = {
    ...admin,
    // The caller has just checked the code that went to this address.
    mailboxProven: true,
    secondStep: secondStepFor([FIRST_ADMIN_ROLE]),
    name: nameFrom(admin.email).account,
  };
  const opened =
    password === undefined
      ? withoutPassword(accounts, person)
      : firstPasswordFor(accounts, person, password);
  const chosen = await opened.catch((err: unknown) => {
    throw err instanceof ApiError ? err : signInServerDown();
  });
  if (!chosen.ok) {
    if (chosen.refused === 'rules') {
      // A provider's explanation can quote what the person typed.
      throw passwordRefused();
    }
    throw chosen.refused === 'ready' ? invalidCode() : signInServerDown();
  }
  return chosen.issueSignInPass;
}
