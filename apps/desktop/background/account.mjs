import { URL } from 'node:url';
import { validId } from './reader.mjs';

async function identify(site) {
  const { data, window } = site;
  if (data.id || data.signedOut || !window || window.isDestroyed()) {
    return;
  }
  const [company] = await site.session.cookies.get({ url: data.address, name: 'lms_company' });
  if (!validId(company?.value) || window.isDestroyed() || data.signedOut || data.id) {
    return;
  }
  data.id = company.value;
  await site.monitor.tick();
}

export function watchWindow(site) {
  const page = site.window.webContents;
  page.on('did-finish-load', () => identify(site));
  page.on('did-start-navigation', (event) => {
    if (event.isMainFrame && /\/(sign-out|logout)(\/|$)/.test(new URL(event.url).pathname)) {
      site.monitor.reset();
    }
  });
  void identify(site);
}

function belongs(cookie, hostname) {
  return cookie.domain?.replace(/^\./, '') === hostname && cookie.path === '/';
}

function changedCompany(data, cookie) {
  return data.id && cookie.value !== data.id;
}

export function watchAccount(site) {
  const hostname = new URL(site.data.address).hostname;
  const changed = (_event, cookie, cause, removed) => {
    if (!belongs(cookie, hostname)) {
      return;
    }
    const auth = cookie.name === 'lms_refresh_token';
    const company = cookie.name === 'lms_company';
    if (!auth && !company) {
      return;
    }
    if (removed) {
      if (cause !== 'overwrite') {
        site.monitor.reset();
      }
      return;
    }
    if (company && changedCompany(site.data, cookie)) {
      site.monitor.reset();
    }
    if (auth && site.data.signedOut) {
      site.data.signedOut = false;
      void identify(site);
    }
  };
  site.session.cookies.on('changed', changed);
  return () => site.session.cookies.off('changed', changed);
}
