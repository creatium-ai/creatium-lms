import { hasSharedSignIn, type Database } from '@open-lms/db';
import {
  type ByCode,
  type CodeLater,
  type FirstPassword,
  type InvitedPerson,
  type SignInAccounts,
} from '../invites/accounts.js';
import { inviteSetup, type InviteSetup } from '../invites/setup.js';

/** What the sign-in server is asked for a person who may be somebody in another LMS too. */
class SharedAccount extends Error {}

/**
 * The accounts as one company's admins may reach them. An account that is, or by its email will
 * be, a person's in another organisation as well is not theirs to change: giving a role here must
 * not make it ask for a code there. The LMS itself still holds an admin role back until this
 * sign-in proves one, so nothing is let in without it.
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
  const code = (given: ByCode): ByCode => ({
    offered: (webOrigin) => given.offered(webOrigin),
    open: async (person) => given.open(await own(person)),
  });
  // Thrown, not answered: the page then says what it says whenever the server gave no answer.
  const later = (given: CodeLater): CodeLater => ({
    serverRole: given.serverRole,
    turnOn: async (person) => {
      if (await hasSharedSignIn(db(), person.personId)) {
        throw new SharedAccount();
      }
      return given.turnOn(person);
    },
  });
  const { firstPassword, byCode, codeLater } = accounts;
  return {
    ...accounts,
    ensureFor: async (person) => accounts.ensureFor(await own(person)),
    ...(firstPassword && { firstPassword: first(firstPassword) }),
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
