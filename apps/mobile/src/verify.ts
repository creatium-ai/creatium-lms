import { companySlug, pageSlug } from './address.ts';
import { cleanName, learnerAddress, pageCompany, type Site } from './company.ts';

// Read the signed-in account in this WebView. Only the active row has aria-current.
// Return the slug and label through a canceled navigation, without a JS bridge to frames.
export function accountCheck(origin: string, reply: string, learner = false) {
  return `
    if (location.origin === ${JSON.stringify(origin)}) {
      const main = !${learner} || document.querySelector('main#learner-main');
      const message = ${learner} && document.querySelector('[data-message]');
      const warning = main && message?.querySelector?.('form[action="/auth/sign-out"][method="post"]');
      const account = main && !message
        ? fetch('/account/lms', { cache: 'no-store', redirect: 'error', mode: 'same-origin' })
        : Promise.resolve({ ok: false });
      account
        .then(response => response.ok ? response.text() : '')
        .then(html => {
          if (warning) {
            return 'warning?' + encodeURIComponent(message.querySelector('h1')?.textContent || '');
          }
          if (!html) {
            return '';
          }
          const doc = new DOMParser().parseFromString(html, 'text/html');
          const row = doc.querySelector('a[aria-current="true"][href^="/account/lms/open?"] [data-address]');
          const address = row?.textContent?.trim() || '';
          if (!address.startsWith(location.host + '/')) {
            return '';
          }
          const name = row.previousElementSibling?.textContent || '';
          return encodeURIComponent(address.slice(location.host.length)) + '?' + encodeURIComponent(name);
        })
        .catch(() => '')
        .then(path => location.replace(${JSON.stringify(reply)} + path));
    }
    true;
  `;
}

// SignIn posts to this path and returns to the page that showed the form.
function signInCheck(page: URL, reply: string, slug: string) {
  return `
    if (location.origin === ${JSON.stringify(page.origin)}) {
      const field = document.querySelector(
        'form[action="/auth/sign-in"][method="post"] input[type="hidden"][name="returnTo"]'
      );
      const match = location.pathname === ${JSON.stringify(page.pathname)} &&
        field?.value === location.pathname;
      location.replace(${JSON.stringify(reply)} + (match ? '${encodeURIComponent('/' + slug)}' : ''));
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
  if (path === 'warning') {
    done(false, undefined, name || 'This account cannot open this LMS');
    return;
  }
  const slug = companySlug(path.replace(/^%2F/i, '/'));
  const { origin } = new URL(site.address);
  const match = !!slug && pageCompany(site, origin, slug);
  if (!match && slug) {
    const active = accountName(name, previous, `${origin}/${slug}`);
    done(false, slug, 'You are signed in to ' + active);
    return;
  }
  done(match, slug);
}

function signInTracker(site: Site) {
  const { origin, pathname } = new URL(site.address);
  let signingIn = false;
  return (url: string, reset = false) => {
    if (reset) {
      signingIn = false;
    }
    const page = new URL(url);
    if (page.origin !== origin || !companySlug(pathname)) {
      return false;
    }
    if (pageSlug(page.pathname) || /^\/auth\/(sign-in|callback|sign-out)$/.test(page.pathname)) {
      signingIn = true;
    }
    return signingIn && page.pathname === '/learner';
  };
}

type Result = (match: boolean, slug?: string, notice?: string) => void;
type Inject = (script: string) => void;

export function verification(site: Site, previous?: Site) {
  const { origin } = new URL(site.address);
  let pending: string | undefined;
  let sequence = 0;
  let checking: string;
  const returning = signInTracker(site);
  function read(url: string, inject: Inject, page?: URL) {
    checking = url;
    pending = `lms-check://account/${++sequence}/`;
    const slug = page && pageSlug(page.pathname);
    inject(page && slug ? signInCheck(page, pending, slug) : accountCheck(origin, pending, !!page));
  }
  function start(url: string, inject: Inject, done: Result) {
    pending = undefined;
    const page = new URL(url);
    if (page.origin !== origin) {
      done(false);
      return;
    }
    const slug = pageSlug(page.pathname);
    if (slug && !pageCompany(site, url)) {
      done(false, slug);
      return;
    }
    read(url, inject, page);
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
