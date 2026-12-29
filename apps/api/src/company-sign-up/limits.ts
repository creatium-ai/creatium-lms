import { ApiError } from '../errors.js';
import { networkOf } from '../http/network-of.js';
import { type Log } from '../http/request-context.js';
import { attemptCap, MOST_STRANGERS, type AttemptCap } from '../invites/attempts.js';

type Env = Readonly<Record<string, string | undefined>>;
export const MINUTE_MS = 60_000;

/** One `COMPANY_SIGN_UP_` number. Empty means it was not given. */
export function limitSetting(
  env: Env,
  suffix: string,
  max = Number.MAX_SAFE_INTEGER,
): number | undefined {
  const name = 'COMPANY_SIGN_UP_' + suffix;
  const given = env[name]?.trim();
  if (!given) {
    return undefined;
  }
  const value = Number(given);
  if (!Number.isSafeInteger(value) || value <= 0 || value > max) {
    throw new Error(`${name} must be a positive whole number up to ${max}`);
  }
  return value;
}

const slowDown = (retryAfterMs: number) =>
  new ApiError('too_many_requests', 'Too many requests. Please try again later.', undefined, {
    retryAfterMs,
  });

export function take(cap: AttemptCap, key: string): void {
  if (!cap.take(key)) {
    throw slowDown(cap.waitMs(key));
  }
}

/** Only the optional mail budget is shared. It never prevents checking an existing code. */
export function signUpLimits(env: Env) {
  const windowMs =
    (limitSetting(env, 'WINDOW_MINUTES', Math.floor(Number.MAX_SAFE_INTEGER / MINUTE_MS)) ?? 15) *
    MINUTE_MS;
  const cap = (most: number) => attemptCap({ most, windowMs, keys: MOST_STRANGERS });
  const lookups = cap(limitSetting(env, 'LOOKUPS_PER_IP') ?? 120);
  const confirmations = cap(limitSetting(env, 'CONFIRMS_PER_IP') ?? 60);
  const perIp = cap(limitSetting(env, 'MAILS_PER_IP') ?? 20);
  const perEmail = cap(limitSetting(env, 'MAILS_PER_EMAIL') ?? 5);
  const ceiling = limitSetting(env, 'MAILS_TOTAL');
  const total = ceiling === undefined ? undefined : cap(ceiling);

  return {
    windowMs,
    minutes: limitSetting(env, 'CODE_MINUTES', 15) ?? 15,
    maxTries: limitSetting(env, 'CODE_TRIES', 5) ?? 5,
    maxCompanies: limitSetting(env, 'MAX_COMPANIES'),
    lookup: (ip: string) => take(lookups, networkOf(ip)),
    confirm: (ip: string) => take(confirmations, networkOf(ip)),
    mail(ip: string, email: string, log: Log) {
      take(perIp, networkOf(ip));
      take(perEmail, email);
      if (total && !total.take('mail')) {
        log({
          level: 'warn',
          msg: 'Company sign-up mail paused. COMPANY_SIGN_UP_MAILS_TOTAL reached.',
        });
        throw slowDown(total.waitMs('mail'));
      }
    },
  };
}
export type SignUpLimits = ReturnType<typeof signUpLimits>;
