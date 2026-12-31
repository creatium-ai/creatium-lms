import { type Database } from '@open-lms/db';
import { type SignUp } from '../company-sign-up/service.js';
import { networkOf } from '../http/network-of.js';
import { type Log } from '../http/request-context.js';
import { attemptCap, MOST_STRANGERS } from '../invites/attempts.js';
import { signInServerDown } from '../invites/refusals.js';
import { type ProvenAccounts, type SignInAccounts } from '../invites/accounts.js';
import { ApiError } from '../errors.js';
import { AccountsFault } from '../sign-in-accounts/fault.js';
import { type JoinInvite } from './invite.js';
import { googlePerson, type ReadPerson } from './provider.js';
import { googleSettings, type GoogleSettings } from './settings.js';

/** Where Google sends the browser back to. Registered with Google letter for letter. */
export const GOOGLE_RETURN_PATH = '/auth/google/callback';

const WINDOW_MS = 15 * 60_000;
/** A whole school or office can share one address, and all of them come at nine. */
const TRIES_PER_ADDRESS = 1000;
const TRIES_PER_ACCOUNT = 20;

type Env = Readonly<Record<string, string | undefined>>;

/** Everything the rest of the API lends to Google sign-in. */
export interface GoogleParts {
  webOrigin: string | undefined;
  accounts: SignInAccounts;
  /** There only where people can sign up. */
  signUp?: SignUp;
  join: JoinInvite;
}

type Limit = (key: string) => void;

export interface GoogleSignIn {
  settings: GoogleSettings;
  person: ReadPerson;
  proven: ProvenAccounts;
  signUp?: SignUp;
  join: JoinInvite;
  /** Counts one try from an internet address, before Google is asked. */
  limitAddress: Limit;
  /** And one of a Google account, once it is known. */
  limitAccount: Limit;
}

function limiter(most: number): Limit {
  const tries = attemptCap({ most, windowMs: WINDOW_MS, keys: MOST_STRANGERS });
  return (key) => {
    if (!tries.take(key)) {
      throw new ApiError(
        'too_many_requests',
        'Too many requests. Please try again later.',
        undefined,
        {
          retryAfterMs: tries.waitMs(key),
        },
      );
    }
  };
}

export function limitPerNetwork(most: number): Limit {
  const limit = limiter(most);
  return (address) => limit(networkOf(address));
}

/** Undefined while it is off. Half-made settings turn it off with one line that names them. */
export function googleSignIn(env: Env, parts: GoogleParts, log: Log): GoogleSignIn | undefined {
  const off = (problem: string): undefined => {
    log({ level: 'warn', msg: `Google sign-in is off: ${problem}` });
  };
  const read = googleSettings(env);
  if (!read.on) {
    return read.problem ? off(read.problem) : undefined;
  }
  const { webOrigin, accounts, signUp, join } = parts;
  if (!webOrigin) {
    return off('LMS_WEB_URL is not set');
  }
  if (!accounts.proven) {
    return off('the sign-in accounts settings (SIGN_IN_ACCOUNTS_URL) are not set');
  }
  return {
    settings: read.settings,
    person: googlePerson(read.settings, new URL(GOOGLE_RETURN_PATH, webOrigin).href),
    proven: accounts.proven,
    ...(signUp ? { signUp } : {}),
    join,
    limitAddress: limitPerNetwork(TRIES_PER_ADDRESS),
    limitAccount: limiter(TRIES_PER_ACCOUNT),
  };
}

export const depsOf = ({ proven }: GoogleSignIn, db: Database) => ({ db, proven });

/** What the sign-in server said is logged where it was asked. */
export async function orDown<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (err) {
    throw err instanceof AccountsFault ? signInServerDown() : err;
  }
}
