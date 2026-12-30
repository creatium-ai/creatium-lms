import { pageOf } from '../chrome/page.mjs';
import { URL } from 'node:url';
import { needsMembership } from './company.mjs';

const AUTH_COOKIE = 'lms_refresh_token';

export function pauseUnverified(data) {
  if (!needsMembership(data)) {
    return;
  }
  if (!data.paused) {
    pauseReminders(data, data.id, data.rows ?? []);
  }
  data.rows = [];
  delete data.id;
  delete data.name;
  delete data.color;
  delete data.publicName;
}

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

// Only a successful course request can establish the home or resume a paused learner.
function identify({ data, window, monitor }) {
  if (!data.id && !data.signedOut && window && !window.isDestroyed()) {
    void monitor.refresh(true).catch(() => {});
  }
}

export function watchWindow(site) {
  const page = pageOf(site.window);
  page.on('did-finish-load', () => {
    identify(site);
    if (site.refreshOnLoad) {
      site.refreshOnLoad = false;
      refreshPanels(site);
    }
  });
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
  identify(site);
}

function belongs(cookie, hostname) {
  return cookie.domain?.replace(/^\./, '') === hostname && cookie.path === '/';
}

/** The sign-in itself, also while the first course check has not worked yet. */
export async function hasSession(site) {
  const url = site.data.address;
  const cookies = await site.session.cookies.get({ url, name: AUTH_COOKIE }).catch(() => []);
  return cookies.length > 0;
}

function refreshPanels(site) {
  site.today?.webContents.send('refresh-today');
  site.refreshReminders?.();
}

function companyChanged(site, value) {
  if (value === site.lastCompany) {
    return;
  }
  site.lastCompany = value;
  site.companyChange = Symbol();
  site.monitor.invalidate();
  site.refreshBar?.();
  site.refreshOnLoad = true;
  refreshPanels(site);
}

export function watchAccount(site) {
  const hostname = new URL(site.data.address).hostname;
  const changed = (_event, cookie, cause, removed) => {
    if (!belongs(cookie, hostname)) {
      return;
    }
    const auth = cookie.name === AUTH_COOKIE;
    const company = cookie.name === 'lms_company';
    if (company) {
      companyChanged(site, removed ? null : cookie.value);
    } else if (auth && removed && cause !== 'overwrite') {
      site.monitor.reset(false, cause === 'expired');
    } else if (auth && !removed && site.data.signedOut) {
      site.data.signedOut = false;
      identify(site);
    }
  };
  site.session.cookies.on('changed', changed);
  return () => site.session.cookies.off('changed', changed);
}
