import { companySlug, pageSlug } from './address.ts';
import { pageCompany, type Site } from './company.ts';

// Read the signed-in account in this WebView. Only the active row has aria-current.
// Return its slug through a canceled navigation, without exposing a JS bridge to frames.
export function accountCheck(origin: string, reply: string) {
  return `
    if (location.origin === ${JSON.stringify(origin)}) {
      fetch('/account/lms', { cache: 'no-store', redirect: 'error', mode: 'same-origin' })
        .then(response => response.ok ? response.text() : '')
        .then(html => {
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

export function verification(site: Site) {
  const { origin } = new URL(site.address);
  let pending = '';
  let sequence = 0;
  let checking = '';
  function read(url: string, inject: (script: string) => void) {
    checking = url;
    pending = 'lms-check://account/' + ++sequence + '/';
    inject(accountCheck(origin, pending));
  }
  function start(url: string, inject: (script: string) => void, done: (match: boolean) => void) {
    pending = '';
    if (pageCompany(site, url)) {
      done(true);
      return;
    }
    const page = new URL(url);
    if (page.origin !== origin || pageSlug(page.pathname)) {
      done(false);
      return;
    }
    read(url, inject);
  }
  function answer(url: string, current: string, done: (match: boolean, slug?: string) => void) {
    if (!pending || !url.startsWith(pending)) {
      return false;
    }
    const path = url.slice(pending.length).replace(/^%2F/i, '/');
    pending = '';
    const slug = current === checking ? companySlug(path) : undefined;
    done(current === checking && pageCompany(site, checking, slug), slug);
    return true;
  }
  return { start, read, answer };
}
