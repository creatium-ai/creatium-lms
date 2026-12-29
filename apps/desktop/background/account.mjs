import { pageOf } from '../chrome/page.mjs';
import { URL } from 'node:url';
import { validId } from './reader.mjs';

export function pauseReminders(site, id, rows) {
  site.paused = { id, rows };
  // An empty course list has no learner ID. Keep only the reminder preferences and check dates.
  if (!rows.length) {
    site.alarms = [];
    site.seen = [];
    site.held = [];
  }
}

export function endSession(site, expired) {
  if (site.id) {
    // A saved address keeps its original company across changes to the reminder account.
    site.homeId ??= site.id;
    if (!site.paused) {
      site.signInNeeded = wantsReminders(site);
      if (expired && site.signInNeeded) {
        pauseReminders(site, site.id, site.rows ?? []);
      }
    }
  }
  if (!expired) {
    delete site.paused;
  }
  site.signedOut = true;
  delete site.id;
  site.rows = [];
  site.next = undefined;
  site.retryAt = undefined;
  site.failures = 0;
}

export function wantsReminders(site) {
  return site.options?.enabled || site.alarms?.length > 0;
}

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
  const page = pageOf(site.window);
  page.on('did-finish-load', () => identify(site));
  page.on('did-start-navigation', (event) => {
    if (!event.isMainFrame) {
      return;
    }
    const target = new URL(event.url);
    if (/\/(sign-out|logout)(\/|$)/.test(target.pathname)) {
      site.monitor.reset();
    } else if (target.pathname === '/auth/sign-in' && site.data.id) {
      // Sign-in can start before the next course check notices an expired session.
      site.monitor.reset(false, true);
    }
  });
  void identify(site);
}

function belongs(cookie, hostname) {
  return cookie.domain?.replace(/^\./, '') === hostname && cookie.path === '/';
}

function changedCompany(data, cookie) {
  const id = data.id ?? data.paused?.id;
  return id && cookie.value !== id;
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
        site.monitor.reset(false, cause === 'expired');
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
