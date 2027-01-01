import { getDomainJoinSettings, type Database } from '@open-lms/db';
import { limitSetting, signUpLimits, take } from '../company-sign-up/limits.js';
import { passwordRule } from '../company-sign-up/password-rule.js';
import { networkOf } from '../http/network-of.js';
import { type Log } from '../http/request-context.js';
import { attemptCap, MOST_STRANGERS } from '../invites/attempts.js';
import { companyAddressesOn } from '../invites/company-look.js';
import { type InviteSetup } from '../invites/setup.js';

const MOST_JOINS = 1_000_000;

/**
 * Counted apart from company sign-up. A whole office can share one address and join on the same
 * morning, so one network may do more here, and still only a part of what a company gets.
 */
function joinLimits(env: NodeJS.ProcessEnv) {
  const perNetwork = limitSetting(env, 'JOINS_PER_IP', MOST_JOINS) ?? 100;
  const limits = signUpLimits({
    ...env,
    COMPANY_SIGN_UP_MAILS_PER_IP: String(perNetwork),
    COMPANY_SIGN_UP_CONFIRMS_PER_IP: String(perNetwork * 3),
  });
  const perCompany = attemptCap({
    most: limitSetting(env, 'JOINS_PER_COMPANY', MOST_JOINS) ?? 1000,
    windowMs: limits.windowMs,
    keys: MOST_STRANGERS,
  });
  return {
    minutes: limits.minutes,
    maxTries: limits.maxTries,
    confirm: (address: string) => limits.confirm(networkOf(address)),
    mail(slug: string, address: string, email: string, log: Log) {
      limits.mail(networkOf(address), email, log);
      try {
        take(perCompany, slug);
      } catch (busy) {
        log({ level: 'warn', msg: `COMPANY_SIGN_UP_JOINS_PER_COMPANY reached for ${slug}.` });
        throw busy;
      }
    },
  };
}

export function domainJoinSetup({ accounts, mailer, webOrigin }: InviteSetup, log: Log) {
  const { byCode } = accounts;
  if (!companyAddressesOn() || !byCode || !webOrigin) {
    return undefined;
  }
  try {
    const rule = passwordRule(accounts, webOrigin);
    const available = async () => mailer.configured && !(await rule.isRequired());
    return { byCode, mailer, rule, available, limits: joinLimits(process.env) };
  } catch (err) {
    log({ level: 'warn', msg: 'Joining by work email is off. ' + (err as Error).message });
    return undefined;
  }
}

export type DomainJoin = NonNullable<ReturnType<typeof domainJoinSetup>>;

/** Only the switch is public. Keycloak is asked only for a company with joining turned on. */
export async function joinLink(db: Database, id: string, setup: DomainJoin | undefined) {
  if (!setup) {
    return {};
  }
  const policy = await getDomainJoinSettings(db, id);
  return policy.enabled && policy.canJoin && (await setup.available())
    ? { joinByDomain: true as const }
    : {};
}
