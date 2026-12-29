import { isIP } from 'node:net';

const HAS_SCHEME = /^[a-z][a-z0-9+.-]*:\/\//i;

/** Longer ones are not asked for. */
export const LONGEST_ADDRESS = 2000;

/** Whether a website can be there: https, on its own port, under a name and not a number. */
export function isWebsite(url: URL): boolean {
  const { href, protocol, port, username, password, hostname } = url;
  const isNamed = isIP(hostname) === 0 && !hostname.startsWith('[') && hostname.includes('.');
  const isShort = href.length <= LONGEST_ADDRESS;
  return isShort && protocol === 'https:' && port === '' && !username && !password && isNamed;
}

/** The website somebody typed, `yourcompany.com` or a whole address. What follows a ? is left out. */
export function websiteOf(typed: string): URL | undefined {
  const text = typed.trim();
  const address = HAS_SCHEME.test(text) ? text.replace(/^http:/i, 'https:') : `https://${text}`;
  const url = URL.parse(address);
  if (!url || !isWebsite(url)) {
    return undefined;
  }
  url.search = '';
  url.hash = '';
  return url;
}
