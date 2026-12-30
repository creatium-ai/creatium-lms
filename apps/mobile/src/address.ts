// Mobile counterpart of contracts/desktop.mjs. Expo supplies a WHATWG URL,
// while the shared module also imports Node's crypto, buffer and URL APIs.
export function webUrl(value: string) {
  if (!/^https?:\/\/[^/]/i.test(value) || /[\s\\]|\p{C}/u.test(value)) {
    return null;
  }
  try {
    const url = new URL(value);
    if (
      url.username ||
      url.password ||
      url.hostname.startsWith('.') ||
      url.hostname.includes('..')
    ) {
      return null;
    }
    return url;
  } catch {
    return null;
  }
}

const shared = new Set(
  (
    'about account admin admin-api analytics api app assets auth billing cmi5 coach companies ' +
    'connections connectors contact courses docs entry health help invite learner learner-api ' +
    'login lti mcp media move play pricing privacy public ready realms resources scim ' +
    'security settings sign-in sign-up signin signup skills start static status support terms www xapi'
  ).split(' '),
);

export function companySlug(path: string) {
  const slug = /^\/([a-z0-9-]{3,40})\/?$/.exec(path)?.[1];
  if (slug && !/^-|-$|--/.test(slug) && !shared.has(slug)) {
    return slug;
  }
}

function plainHost(url: URL, authority: string) {
  return (
    (authority === url.host || authority === url.hostname + ':443') &&
    !url.hostname.endsWith('.') &&
    !/(^|\.)xn--/.test(url.hostname) &&
    !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
  );
}

/** The home of a site with one company, as its code says it. */
const LEARNER = '/learner';

const homePath = (path: string) => path.length < 2 || path === LEARNER || companySlug(path);

export function setupAddress(value: unknown) {
  if (typeof value !== 'string' || value.length > 2048 || /[?#@]/.test(value)) {
    return null;
  }
  const parts = /^https:\/\/([^/]+)(.*)$/i.exec(value);
  if (!parts || !homePath(parts[2])) {
    return null;
  }
  const url = webUrl(value);
  return url && url.href.length <= 2048 && plainHost(url, parts[1].toLowerCase()) ? url.href : null;
}

export function setupLink(raw: string | null) {
  if (!raw || raw.length > 8192 || !/^yourlms:\/\/setup\?site=[^#&\s\\]+$/.test(raw)) {
    return null;
  }
  try {
    return setupAddress(decodeURIComponent(raw.slice(raw.indexOf('=') + 1).replace(/\+/g, ' ')));
  } catch {
    return null;
  }
}

/** A code holds a company's learner page. Its LMS is the address before that. */
export function scanAddress(value: string) {
  const home = setupLink(value) ?? setupAddress(value);
  if (home || value.length > 2048 || !value.endsWith(LEARNER)) {
    return home;
  }
  const base = setupAddress(value.slice(0, -LEARNER.length));
  return base && companySlug(new URL(base).pathname) && !base.endsWith('/') ? base + LEARNER : null;
}

export function pageSlug(path: string) {
  const base = path.endsWith(LEARNER) ? path.slice(0, -LEARNER.length) : path;
  return base !== path && base.endsWith('/') ? undefined : companySlug(base);
}

export function learnerEntry(address: string, entry: unknown) {
  return entry === address + LEARNER && scanAddress(entry) === entry ? entry : undefined;
}

export function companyHome(entry: string) {
  const { origin, pathname } = new URL(entry);
  const base = pathname.slice(0, -LEARNER.length);
  return pathname.endsWith(LEARNER) && companySlug(base) ? origin + base : entry;
}

export function setupChoice(
  saved: string | undefined,
  address: string | null,
  work: string | null,
) {
  if (!address || saved === address) {
    return 'keep';
  }
  return work && new URL(work).origin === new URL(address).origin ? 'open' : 'confirm';
}
