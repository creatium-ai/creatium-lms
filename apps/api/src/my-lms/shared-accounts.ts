import {
  aloneWithAddress,
  hasSharedSignIn,
  hasSignInService,
  recordFirstPassword,
  type Database,
} from '@open-lms/db';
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
import { inTurn } from '../scorm/content/at-once.js';

const LINES = 3;
const inLine = inTurn(15);
let next = 0;

/**
 * Three joins at a time, whoever they are for. Each holds a database connection while the sign-in
 * server answers: its lock has to last from the look at the account until the way in is set.
 * Others wait here without one, so a slow sign-in server never takes them all.
 */
export const inJoinTurn = <T>(work: () => Promise<T>): Promise<T> =>
  inLine(`join-${next++ % LINES}`, work);

/** Two servers asked at the same moment must not both find the account without a way in. */
async function joinAlone(
  db: Database,
  person: InvitedPerson,
  password: string | undefined,
  given: JoinByInvite,
): Promise<PasswordChosen> {
  const join = () => given(person, password);
  const done = await inJoinTurn(() =>
    aloneWithAddress(db, person.email, (tx) =>
      password === undefined ? join() : recordFirstPassword(tx, person, join),
    ),
  );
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
    async (person, password) =>
      joinAlone(db(), await own(person), password, given);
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
