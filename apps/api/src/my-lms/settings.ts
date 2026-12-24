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

/** Whether an account here can get a second LMS at all: by an invite, or by making one. */
export const accountsShareLms = (env: Env): boolean =>
  env.COMPANY_SIGN_UP === 'true' && env.COMPANY_ADDRESSES === 'true';

/**
 * Whether the person came in by themselves, or through a sign-in service the operator trusts for
 * every LMS. A school's or company's own service speaks for one organisation: whoever runs it can
 * sign in as any of its people, and must not get into their other LMSs that way.
 */
export function speaksForEvery(env: Env, provider: string | undefined): boolean {
  const trusted = (env.COMPANY_SIGN_UP_PROVIDERS ?? 'google').split(',').map((one) => one.trim());
  return provider === undefined || trusted.includes(provider);
}
