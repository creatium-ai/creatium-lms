import { aloneWithAddress, hasSharedSignIn, hasSignInService, type Database } from '@open-lms/db';
import {
  type ByCode,
  type CodeLater,
  type FirstPassword,
  type InvitedPerson,
  type JoinByInvite,
  type PasswordChosen,
  type SignInAccounts,
} from '../invites/accounts.js';
import { tooManyTries } from '../invites/refusals.js';
import { inviteSetup, type InviteSetup } from '../invites/setup.js';

/** Two servers asked at the same moment must not both find the account without a way in. */
async function joinAlone(db: Database, person: InvitedPerson, join: () => Promise<PasswordChosen>) {
  const done = await aloneWithAddress(db, person.email, join);
  if (!done) {
    throw tooManyTries();
  }
  return done.result;
}

/**
 * The accounts as one company's admins may reach them. An account that is used in another
 * organisation as well is not theirs to change: giving a role here must not make it ask for a code
 * there. The LMS itself still holds an admin role back until this sign-in proves one, and the
 * person turns that on themselves (`countMyCode`).
 *
 * Not for company sign-up, whose person is not written yet while it asks.
 */
export function accountsOfOneCompany(db: () => Database, accounts: SignInAccounts): SignInAccounts {
  const own = async (person: InvitedPerson): Promise<InvitedPerson> =>
    person.secondStep && (await hasSharedSignIn(db(), person.personId))
      ? { ...person, secondStep: false }
      : person;
  const first = (given: FirstPassword): FirstPassword => ({
    stateOf: (person) => given.stateOf(person),
    choose: async (person, password) => given.choose(await own(person), password),
  });
  const joinAs =
    (given: JoinByInvite): JoinByInvite =>
    async (person, password) => {
      const theirs = await own(person);
      return joinAlone(db(), theirs, () => given(theirs, password));
    };
  const code = (given: ByCode): ByCode => ({
    offered: (webOrigin) => given.offered(webOrigin),
    open: async (person) => given.open(await own(person)),
  });
  // The answer is the one for any account, or it would tell an admin that this one is shared.
  const later = (given: CodeLater): CodeLater => ({
    serverRole: given.serverRole,
    turnOn: async (person) =>
      given.turnOn({ ...person, leaveAsIs: await hasSharedSignIn(db(), person.personId) }),
  });
  const { firstPassword, join, byCode, codeLater } = accounts;
  return {
    ...accounts,
    ensureFor: async (person) =>
      accounts.ensureFor({
        ...(await own(person)),
        codeBeforeJoin: !(await hasSignInService(db(), person.organisationId)),
      }),
    ...(firstPassword && { firstPassword: first(firstPassword) }),
    ...(join && { join: joinAs(join) }),
    ...(byCode && { byCode: code(byCode) }),
    ...(codeLater && { codeLater: later(codeLater) }),
  };
}

/** How invites go out, with accounts that one company's admins cannot use against another. */
export function invitesOf(
  db: () => Database,
  { invites }: { invites?: Partial<InviteSetup> },
): InviteSetup {
  const given = inviteSetup(invites);
  return { ...given, accounts: accountsOfOneCompany(db, given.accounts) };
}
