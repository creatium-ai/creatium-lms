import { companySlug, pageSlug } from './address.ts';
import { cleanName, learnerAddress, pageCompany, type Site } from './company.ts';

function mainSelector(path: string, allowAdmin = true) {
  if (path === '/learner') {
    return 'main#learner-main';
  }
  if (allowAdmin && /^\/admin(?:\/|$)/.test(path)) {
    return 'main#admin-main';
  }
}

const signInField =
  'form[action="/auth/sign-in"][method="post"] input[type="hidden"][name="returnTo"]';

// Only the active row has aria-current. Send its slug and label by canceled navigation.
const readAccount = `
  fetch('/account/lms', { cache: 'no-store', redirect: 'error', mode: 'same-origin' })
    .then(response => response.ok ? response.text() : '')
    .then(html => {
      if (!html) return '';
      const doc = new DOMParser().parseFromString(html, 'text/html');
      const row = doc.querySelector('a[aria-current="true"][href^="/account/lms/open?"] [data-address]');
      const address = row?.textContent?.trim() || '';
      if (!address.startsWith(location.host + '/')) return '';
      const name = row.previousElementSibling?.textContent || '';
      return encodeURIComponent(address.slice(location.host.length)) + '?' + encodeURIComponent(name);
    })
    .catch(() => '')
    .then(send);
`;

// A sign-in form must post back to the LMS and return to the page that showed it.
function signInCheck(match = 'single') {
  return `
    const field = document.querySelector('${signInField}');
    send(field?.value === location.pathname ? '${match}' : '');
  `;
}

// Only a sign-in form or a recognized home can confirm setup or a sign-in return.
function pageCheck(path: string, single: boolean, saved: boolean, slug?: string) {
  if (!single && slug) {
    return signInCheck(encodeURIComponent('/' + slug));
  }
  const main = mainSelector(path, saved || !single);
  if (!main) {
    return single && /^\/(?:sign-in|admin)?$/.test(path) ? signInCheck() : undefined;
  }
  return `
    const main = document.querySelector('${main}');
    const message = document.querySelector('[data-message]');
    if (main && message?.querySelector?.('form[action="/auth/sign-out"][method="post"]')) {
      const action = message.querySelector('[data-steps] > button') ? 'retry?' : 'warning?';
      send(action + encodeURIComponent(message.querySelector('h1')?.textContent || ''));
    } else if (message) {
      send('');
    } else if (!main) {
      ${single ? signInCheck() : "send('');"}
    } else {
      ${single ? "send('single');" : readAccount}
    }
  `;
}

function script(origin: string, reply: string, page: URL, check: string) {
  return `
    if (location.origin === ${JSON.stringify(origin)}) {
      const send = value => location.replace(${JSON.stringify(reply)} + value);
      if (location.pathname !== ${JSON.stringify(page.pathname)}) {
        send('');
      } else {
        ${check}
      }
    }
    true;
  `;
}

export function signOut(site: Site) {
  const { origin, pathname } = new URL(learnerAddress(site.address));
  return `
    if (location.origin === ${JSON.stringify(origin)}) {
      const form = document.createElement('form');
      form.method = 'post';
      form.action = location.origin + '/auth/sign-out';
      const field = document.createElement('input');
      field.type = 'hidden';
      field.name = 'returnTo';
      field.value = ${JSON.stringify(pathname)};
      form.append(field);
      document.body.append(form);
      form.submit();
    }
    true;
  `;
}

function replyName(value: string) {
  try {
    return cleanName(decodeURIComponent(value));
  } catch {
    return undefined;
  }
}

function accountName(name: string | undefined, previous: Site | undefined, address: string) {
  const known = previous && learnerAddress(previous.address) === learnerAddress(address);
  return name || (known && cleanName(previous.name)) || 'another LMS';
}

function result(site: Site, previous: Site | undefined, reply: string, done: Result) {
  const [path, text = ''] = reply.split('?');
  const name = replyName(text);
  if (path === 'warning' || path === 'retry') {
    done(false, undefined, name || 'This account cannot open this LMS', path === 'retry');
    return;
  }
  const slug = companySlug(path.replace(/^%2F/i, '/'));
  const { origin, pathname } = new URL(site.address);
  if (!companySlug(pathname)) {
    done(path === 'single', slug);
    return;
  }
  const match = !!slug && pageCompany(site, origin, slug);
  if (!match && slug) {
    const active = accountName(name, previous, `${origin}/${slug}`);
    done(false, slug, 'You are signed in to ' + active);
    return;
  }
  done(match, slug);
}

function signInTracker(site: Site) {
  const { origin } = new URL(site.address);
  let signingIn = false;
  return (url: string, reset = false) => {
    if (reset) {
      signingIn = false;
    }
    const page = new URL(url);
    if (page.origin !== origin) {
      return false;
    }
    if (pageSlug(page.pathname) || /^\/auth\/(sign-in|callback|sign-out)$/.test(page.pathname)) {
      signingIn = true;
    }
    return signingIn && !!mainSelector(page.pathname);
  };
}

type Result = (match: boolean, slug?: string, notice?: string, retry?: boolean) => void;
type Inject = (script: string) => void;

export function verification(site: Site, previous?: Site) {
  const { origin, pathname } = new URL(site.address);
  const single = !companySlug(pathname);
  let pending: string | undefined;
  let sequence = 0;
  let checking: string;
  const returning = signInTracker(site);
  function read(url: string, inject: Inject, check = readAccount) {
    checking = url;
    pending = `lms-check://account/${++sequence}/`;
    inject(script(origin, pending, new URL(url), check));
  }
  function start(url: string, inject: Inject, done: Result, saved = false) {
    pending = undefined;
    const page = new URL(url);
    if (page.origin !== origin) {
      done(false);
      return;
    }
    const slug = pageSlug(page.pathname);
    const check = pageCheck(page.pathname, single, saved, slug);
    if (!check || (slug && !pageCompany(site, url))) {
      done(false, slug);
      return;
    }
    read(url, inject, check);
  }
  function answer(url: string, current: string, done: Result) {
    if (!pending || !url.startsWith(pending)) {
      return false;
    }
    const reply = current === checking ? url.slice(pending.length) : '';
    pending = undefined;
    returning(current, true);
    result(site, previous, reply, done);
    return true;
  }
  return { start, read, answer, returning };
}
