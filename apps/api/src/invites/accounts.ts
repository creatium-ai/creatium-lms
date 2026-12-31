import { needsCode, type InviteAccount, type SignInCode } from '@open-lms/contracts';
import { adminMfaRequired } from '../auth/settings.js';

export interface InvitedPerson {
  personId: string;
  organisationId: string;
  email: string;
  /**
   * A role of theirs is only given to a sign-in that proved a one-time code, so their account
   * has to be one the sign-in server asks for it.
   */
  secondStep: boolean;
  /** Given when the account is made. Without it the sign-in server asks at the first sign-in. */
  name?: { firstName: string; lastName: string };
  /**
   * What the LMS calls them already. The sign-in server still asks, with this filled in: an account
   * can be used in several companies, so its name is for its owner to say.
   */
  knownAs?: { firstName: string; lastName: string };
  /**
   * They typed a code from this mailbox a moment ago, and nobody in the LMS has the address. Never
   * set for an invite: its link can be passed on.
   */
  mailboxProven?: true;
  /** For a new learner only. Check an existing subject before giving it a way in. */
  mayReuseAccount?: (subject: string) => Promise<boolean>;
  /**
   * An emailed code may let them in before they open their invite. Left out for a company that has
   * its own sign-in service: that service alone says who may come in.
   */
  codeBeforeJoin?: boolean;
}

/** By the setting and the one list of roles that need a code: the ones sign-in itself goes by. */
export const secondStepFor = (roles: readonly string[]): boolean =>
  adminMfaRequired(process.env) && roles.some(needsCode);

/** Available only for an account that had no way in until a moment ago, and was given its first. */
export type IssueSignInPass = () => string | undefined;

/**
 * How choosing a first password went. `ready`: the account can be signed in to already, so
 * nothing was set. `none`: there is no account to set it on. `rules`: the sign-in server's
 * password rules refused it, with its own sentence about them when it gave one.
 */
export type PasswordChosen =
  | { ok: true; issueSignInPass?: IssueSignInPass }
  | { ok: false; refused: 'ready' | 'none' }
  | { ok: false; refused: 'rules'; rule?: string };

/** The first password of the account an invite made, chosen by whoever holds the invite link. */
export interface FirstPassword {
  stateOf(person: InvitedPerson): Promise<InviteAccount>;
  /** Sets a password only on an account that has none, and never replaces one. */
  choose(person: InvitedPerson, password: string): Promise<PasswordChosen>;
}

/**
 * Lets whoever holds a working invite link into the account that waits for them: with the first
 * password they chose, or without one, to sign in by emailed code. An account that can be signed
 * in to already is refused as `ready` and never changed.
 */
export type JoinByInvite = (person: InvitedPerson, password?: string) => Promise<PasswordChosen>;

/** For someone who signs in with an emailed code and chose no password. */
export interface ByCode {
  /** Whether that works on this install right now. Throws when the sign-in server is silent. */
  offered(webOrigin: string): Promise<boolean>;
  open(person: InvitedPerson): Promise<PasswordChosen>;
}

/**
 * How things stand with an account whose owner has just proved who they are, without a code of
 * ours. `unproven`: nobody has shown yet that its address is theirs. `closed`: it is turned off, a
 * school, a company or a directory decides over it, or nobody can sign in to it. `waiting`: made for an
 * invite that nobody has used yet. A `ready` one without a pass asks for more than this proof.
 */
export type Standing =
  | { state: 'none' | 'unproven' | 'waiting' | 'closed' }
  | {
      state: 'ready';
      signInId: string;
      email: string;
      signInPass?: string;
      passwordSince?: number;
    };

/** Reads only. Each throws when the sign-in server cannot tell. */
export interface ProvenAccounts {
  byEmail(email: string): Promise<Standing>;
  byId(signInId: string): Promise<Standing>;
}

/** The signed-in person's own account, as far as they may change it themselves. */
export interface OwnAccount {
  password: boolean;
  /** When the password was made, changed or reset, in milliseconds, where the server says so. */
  passwordSince?: number;
  /** False when a school, a company or a directory looks after it. */
  managedHere: boolean;
  /** When their authenticator was set up, in milliseconds. Left out when there is none. */
  twoStepSince?: number;
}

/** By the id a sign-in carries, never by an address. Everything throws when it cannot tell. */
export interface OwnAccounts {
  look(signInId: string): Promise<OwnAccount | undefined>;
  setPassword(
    signInId: string,
    password: string,
  ): Promise<{ ok: true } | { ok: false; rule?: string }>;
  /** False when someone already removed the last authenticator. */
  turnOffTwoStep(signInId: string): Promise<boolean>;
  /**
   * Who else can sign this account in: the alias of each service linked to it, and
   * `directory:<id>` for a directory it comes from. Undefined when there is no such account.
   */
  tiedTo(signInId: string): Promise<string[] | undefined>;
  /** Has sign-in ask for the code in the way that counts for an admin role. */
  askForCode(signInId: string): Promise<void>;
}

/** Whose account it is. `signInId` is the one their sign-in carries, null before the first. */
export interface PersonLater extends Pick<InvitedPerson, 'personId' | 'email'> {
  signInId: string | null;
  /** Answer as for anybody, but leave the account alone: it is used in another LMS too. */
  leaveAsIs?: boolean;
}

/** For someone given a role that needs a code after their account was made. */
export interface CodeLater {
  /** The sign-in server's role that makes it ask. */
  readonly serverRole: string;
  /** Turns the code on where that is safe, and says how things stand. Throws when it cannot tell. */
  turnOn(person: PersonLater): Promise<SignInCode['state']>;
}

/**
 * Makes sure an invited person can get a sign-in account. With `noAccounts` nothing is done: an
 * organisation's own sign-in (school or company) already knows its people. An install that runs
 * the bundled sign-in server can have the account made here ("Accounts for other people" in
 * docs/deploy.md), without the invite service changing.
 */
export interface SignInAccounts {
  /** When creation is confirmed, the returned password setter is bound to that new account. */
  ensureFor(person: InvitedPerson): Promise<void | FirstPassword>;
  /** Read-only lookup before a person exists here, for public company sign-up. */
  canSignIn?(email: string): Promise<boolean>;
  /**
   * The account with this address, right after a code from its mailbox was typed. Undefined when
   * someone else looks after it. No pass when the code must not be enough to sign in. Reads only.
   */
  passFor?(email: string): Promise<{ signInId: string; signInPass?: string } | undefined>;
  /** There only when someone who proved who they are elsewhere can be signed in here. */
  readonly proven?: ProvenAccounts;
  /** There only when the person can choose their first password through their invite link. */
  readonly firstPassword?: FirstPassword;
  /** There only when an invited person can come in through their link, without another sign-in. */
  readonly join?: JoinByInvite;
  /** There only when accounts can be made that need no password. */
  readonly byCode?: ByCode;
  /** There only when people can change their own password and authenticator through the LMS. */
  readonly own?: OwnAccounts;
  /** There only when the sign-in server can be told to ask someone for a one-time code. */
  readonly codeLater?: CodeLater;
}

/**
 * For the answer to an invite: said only by an install that makes each account and lets the
 * person choose its password, so nobody is told to make accounts by hand. About the install,
 * never about one person or account.
 */
export const installFact = (accounts: SignInAccounts): { makesAccounts?: true } =>
  accounts.firstPassword === undefined ? {} : { makesAccounts: true };

export const noAccounts: SignInAccounts = { ensureFor: () => Promise.resolve() };
