/** Mail services anybody can have an address with, by their whole domain. */
const SERVICES: ReadonlySet<string> = new Set([
  'aol.com',
  'duck.com',
  'fastmail.com',
  'fastmail.fm',
  'gmail.com',
  'googlemail.com',
  'guerrillamail.com',
  'hey.com',
  'hushmail.com',
  'icloud.com',
  'inbox.com',
  'mac.com',
  'mail.com',
  'mail.ru',
  'mailinator.com',
  'me.com',
  'msn.com',
  'naver.com',
  'pm.me',
  'proton.me',
  'protonmail.ch',
  'protonmail.com',
  'qq.com',
  'rediffmail.com',
  'rocketmail.com',
  'sina.com',
  'tempmail.com',
  'tuta.com',
  'tuta.io',
  'tutanota.com',
  'web.de',
  'yopmail.com',
  'ymail.com',
  '126.com',
  '163.com',
]);

/** These have a domain in many countries, such as yahoo.co.uk and outlook.fr. */
const IN_MANY_COUNTRIES =
  /^(?:gmx|hotmail|live|outlook|yahoo|yandex|zoho(?:mail)?)\.(?:com?\.)?[a-z]{2,4}$/;

/** Whether anybody could have an address here, so it says nothing about who somebody works for. */
export function isPublicMail(domain: string): boolean {
  const parts = domain.toLowerCase().split('.');
  // A name under one of them is theirs too.
  return parts.some((_, at) => {
    const under = parts.slice(at).join('.');
    return SERVICES.has(under) || IN_MANY_COUNTRIES.test(under);
  });
}
