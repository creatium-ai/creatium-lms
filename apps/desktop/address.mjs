import { URL } from 'node:url';

const LOCAL = new Set(['localhost', '127.0.0.1', '[::1]']);
const MAX_ADDRESS = 2048;

function isHostname(host) {
  return !host.startsWith('.') && !host.includes('..');
}

function isBareAddress(host) {
  return host.includes('.') || LOCAL.has(host) || host.startsWith('[');
}

/** A browser URL, never a file or a custom protocol. Only a local LMS can use HTTP. */
export function webUrl(value) {
  if (typeof value !== 'string' || /[\s\\]/u.test(value) || !/^https?:\/\/[^/]/i.test(value)) {
    return null;
  }
  const url = URL.parse(value);
  if (!url || url.username || url.password || !isHostname(url.hostname)) {
    return null;
  }
  return url.protocol === 'https:' || LOCAL.has(url.hostname) ? url : null;
}

/** Keep the company path. A shared sign-in link or lesson URL with parameters is not a site address. */
export function siteAddress(value) {
  if (typeof value !== 'string') {
    return null;
  }
  const text = value.trim();
  if (!text || text.length > MAX_ADDRESS || /[?#@]/.test(text)) {
    return null;
  }
  const explicit = /^https?:\/\//i.test(text);
  const url = webUrl(explicit ? text : 'https://' + text);
  if (!url) {
    return null;
  }
  if (!explicit && !isBareAddress(url.hostname)) {
    return null;
  }
  return url.href;
}

/** A remote page cannot inherit the launcher's local privileges, even after redirection. */
export function destination(origin, value) {
  const url = webUrl(value);
  if (!url) {
    return 'blocked';
  }
  return url.origin === origin ? 'inside' : 'browser';
}
