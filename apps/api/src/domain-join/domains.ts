import { domainToASCII } from 'node:url';
import { NewPersonBody, PEOPLE_LIMITS } from '@open-lms/contracts';
import { ApiError } from '../errors.js';

// This list guards against accidental approval. Every other domain still requires DNS proof.
const PUBLIC_MAIL = new Set(
  `gmail.com googlemail.com outlook.com live.com hotmail.com msn.com yahoo.com ymail.com
  rocketmail.com icloud.com mac.com me.com privaterelay.appleid.com aol.com aim.com
  proton.me protonmail.com protonmail.ch pm.me tutanota.com tuta.com tuta.io fastmail.com
  fastmail.fm hey.com mail.com gmx.com gmx.net web.de posteo.de zoho.com zohomail.com
  yandex.com yandex.ru ya.ru mail.ru bk.ru inbox.ru list.ru rambler.ru rediffmail.com
  qq.com foxmail.com 163.com 126.com yeah.net sina.com sohu.com naver.com daum.net hanmail.net
  seznam.cz orange.fr free.fr laposte.net libero.it mailinator.com yopmail.com guerrillamail.com
  sharklasers.com trashmail.com tempmail.com maildrop.cc dispostable.com 10minutemail.com
  comcast.net cox.net verizon.net att.net sbcglobal.net bellsouth.net btinternet.com
  blueyonder.co.uk ntlworld.com virginmedia.com sky.com t-online.de freenet.de email.com
  inbox.com hushmail.com mailfence.com tutanota.de tutamail.com keemail.me`.split(/\s+/),
);
const REGIONAL_PROVIDER = /^(yahoo|outlook|hotmail|live|gmx|aol|yandex)\.(co\.|com\.)?[a-z]{2}$/;
const LABEL = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
const TLD = /^(?:[a-z]{2,63}|xn--[a-z0-9-]+)$/;
// Leave room for "_lms-join." in the DNS question.
const MAX_DOMAIN = 243;

function domainOf(raw: string): string | undefined {
  // domainToASCII also accepts URL delimiters and percent escapes. Reject them before conversion.
  if (!/^[\p{L}\p{M}\p{N}.-]+$/u.test(raw)) {
    return undefined;
  }
  const domain = domainToASCII(raw);
  const labels = domain.split('.');
  if (domain.length > MAX_DOMAIN || labels.length < 2 || !TLD.test(labels.at(-1)!)) {
    return undefined;
  }
  return labels.every((label) => LABEL.test(label)) ? domain : undefined;
}

function publicMail(domain: string): boolean {
  const labels = domain.split('.');
  return labels.some((_, index) => {
    const suffix = labels.slice(index).join('.');
    return PUBLIC_MAIL.has(suffix) || REGIONAL_PROVIDER.test(suffix);
  });
}

export function approvedDomains(raw: string[]): string[] {
  const seen = new Set<string>();
  return raw.map((name, index) => {
    const domain = domainOf(name.trim());
    const invalid = (message: string) =>
      new ApiError('validation_failed', message, [{ path: 'body.domains.' + index, message }]);
    if (!domain) {
      throw invalid('Enter a work email domain.');
    }
    if (publicMail(domain)) {
      throw invalid('Use a company domain. Public email providers are not allowed.');
    }
    if (seen.has(domain)) {
      throw invalid('List each domain once.');
    }
    seen.add(domain);
    return domain;
  });
}

/** Syntax only. The public form must accept a public mailbox as readily as a work address. */
export function workAddress(raw: string): string | undefined {
  const [local, host, extra] = raw.trim().split('@');
  if (!host || extra !== undefined || local.includes('+') || !/^[!-~]{1,64}$/.test(local)) {
    return undefined;
  }
  const domain = domainOf(host);
  const email = local.toLowerCase() + '@' + domain;
  if (!domain || email.length > PEOPLE_LIMITS.email) {
    return undefined;
  }
  // The usual person schema accepts only letter-only top-level domains. We checked the IDN above.
  const check = email.replace(/\.xn--[a-z0-9-]+$/, '.test');
  return NewPersonBody.shape.email.safeParse(check).success ? email : undefined;
}
