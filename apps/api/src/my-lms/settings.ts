import { limitSetting } from '../company-sign-up/limits.js';

type Env = Readonly<Record<string, string | undefined>>;

const MORE = ['admins', 'anyone', 'off'] as const;
/** Who may make another LMS: admins of one they have, everyone with an account, or nobody. */
export type WhoMayMake = (typeof MORE)[number];

const MOST = 1000;
const MOST_BY_DEFAULT = 10;

export interface MoreLms {
  who: WhoMayMake;
  maxPerAccount: number;
}

/** Throws with the name of a setting that cannot be used. */
export function moreLmsSettings(env: Env): MoreLms {
  const given = env.COMPANY_SIGN_UP_MORE?.trim() || 'admins';
  const who = MORE.find((one) => one === given);
  if (!who) {
    throw new Error(`COMPANY_SIGN_UP_MORE must be one of ${MORE.join(', ')}`);
  }
  return { who, maxPerAccount: limitSetting(env, 'MAX_PER_ACCOUNT', MOST) ?? MOST_BY_DEFAULT };
}

export const companiesSignUp = (env: Env): boolean =>
  env.COMPANY_SIGN_UP === 'true' && env.COMPANY_ADDRESSES === 'true';

/**
 * Whether an account here can get a second LMS at all: by an invite, or by making one. Off until
 * the operator turns it on, as an older API would mix the roles of an account that has two.
 */
export const accountsShareLms = (env: Env): boolean =>
  companiesSignUp(env) && env.COMPANY_SHARED_ACCOUNTS === 'true';
