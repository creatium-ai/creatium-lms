import { linkScheme } from '../packaging/product.mjs';
import { URL } from 'node:url';
import { siteAddress, webUrl } from '../address.mjs';

const id = '[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}';
export const learner = new RegExp(
  '^/(?:learner|courses(?:/' + id + '(?:/items/' + id + ')?)?)$',
  'i',
);

// The exact saved home distinguishes two companies on the same host. Only
// learner routes are accepted, never a redirect, arbitrary URL or sign-in token.
function parse(raw) {
  if (typeof raw !== 'string' || raw.length > 8192 || /[\s\\#]/u.test(raw)) {
    return null;
  }
  if (!raw.startsWith(linkScheme + '://open?')) {
    return null;
  }
  const url = URL.parse(raw);
  if (!url || url.searchParams.size !== 2) {
    return null;
  }
  return url.searchParams;
}

export function emailLink(raw, addresses) {
  const query = parse(raw);
  if (!query) {
    return null;
  }
  const home = query.get('site');
  // The launcher stores a root URL with a trailing slash even if the person
  // entered just the origin. Do not normalize or discard company paths.
  const address = webUrl(home)?.origin === home ? home + '/' : home;
  const route = query.get('path');
  if (!address || !addresses.includes(address) || siteAddress(address) !== address) {
    return null;
  }
  if (!learner.test(route)) {
    return null;
  }
  const target = webUrl(new URL(route, address).href);
  if (target?.origin !== new URL(address).origin) {
    return null;
  }
  return { address, route, href: target.href };
}

export function fromArguments(argv) {
  return argv.find((argument) => argument.toLowerCase().startsWith(linkScheme + ':'));
}
