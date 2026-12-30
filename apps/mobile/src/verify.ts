import { companySlug, pageSlug } from './address.ts';
import { pageCompany, type Site } from './company.ts';

// Read the signed-in account in this WebView. Only the active row has aria-current.
// Return its slug through a canceled navigation, without exposing a JS bridge to frames.
export function accountCheck(origin: string, reply: string, learner = false) {
  return `
    if (location.origin === ${JSON.stringify(origin)}) {
      const ready = !${learner} || (document.querySelector('main#learner-main') &&
        !document.querySelector('[data-message]'));
      const account = ready
        ? fetch('/account/lms', { cache: 'no-store', redirect: 'error', mode: 'same-origin' })
        : Promise.resolve({ ok: false });
      account
        .then(response => response.ok ? response.text() : '')
        .then(html => {
          if (!html) {
            return '';
          }
          const doc = new DOMParser().parseFromString(html, 'text/html');
          const row = doc.querySelector('a[aria-current="true"][href^="/account/lms/open?"] [data-address]');
          const address = row?.textContent?.trim() || '';
          return address.startsWith(location.host + '/') ? address.slice(location.host.length) : '';
        })
        .catch(() => '')
        .then(path => location.replace(${JSON.stringify(reply)} + encodeURIComponent(path)));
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

/** A verified form identifies the requested company until sign-in opens the shared home. */
export function afterSignIn(confirmed: string | undefined, url: string) {
  if (!confirmed) {
    return false;
  }
  const form = new URL(confirmed);
  const page = new URL(url);
  return !!pageSlug(form.pathname) && page.origin === form.origin && page.pathname === '/learner';
}

type Result = (match: boolean, slug?: string) => void;
type Inject = (script: string) => void;

export function verification(site: Site) {
  const { origin } = new URL(site.address);
  let pending: string | undefined;
  let sequence = 0;
  let checking: string;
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
    const path = url.slice(pending.length).replace(/^%2F/i, '/');
    pending = undefined;
    const slug = current === checking ? companySlug(path) : undefined;
    done(!!slug && pageCompany(site, origin, slug), slug);
    return true;
  }
  return { start, read, answer };
}
