import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import { URL } from 'node:url';
import { app, Menu, clipboard, dialog, shell } from 'electron';
import { pageOf } from '../chrome/page.mjs';
import { pageName } from '../site-name.mjs';
import { pageCompany } from '../background/open.mjs';
import { destination } from '../address.mjs';
import { learningTime } from './event.mjs';
import { Subscription, learner } from './link.mjs';

export async function download(win, fields, calendar) {
  if (!calendar) {
    return 'window';
  }
  return saveEvent(win, fields, calendar.current);
}

async function saveEvent(win, fields, current) {
  if (!(await current())) {
    return 'window';
  }
  try {
    const event = learningTime(fields);
    const { canceled, filePath } = await dialog.showSaveDialog(win, {
      title: 'Save learning time',
      defaultPath: 'Learning time.ics',
      filters: [{ name: 'Calendar event', extensions: ['ics'] }],
    });
    if (canceled || win.isDestroyed()) {
      return '';
    }
    if (!(await current())) {
      return 'window';
    }
    if (path.extname(filePath).toLowerCase() !== '.ics') {
      return 'Choose a file ending in .ics.';
    }
    await writeFile(filePath, event, { flag: 'wx', mode: 0o600 });
    if (await shell.openPath(filePath)) {
      return 'Saved. Open the file in your calendar app.';
    }
    return 'Saved. Add the event in your calendar app.';
  } catch (error) {
    if (error instanceof RangeError) {
      return 'Check the times, including any clock changes.';
    }
    if (error.code === 'EEXIST') {
      return 'That file already exists. Choose a new name.';
    }
    return 'Could not save the event. Try another folder.';
  }
}

export function subscription(win, site) {
  const owner = site?.window;
  if (!owner || owner.isDestroyed()) {
    return;
  }
  const page = pageOf(owner);
  const origin = new URL(site.data.address).origin;
  if (
    page.isDestroyed() ||
    page.isLoadingMainFrame() ||
    destination(origin, page.getURL()) !== 'inside'
  ) {
    return;
  }
  const name = pageName(page, site.data);
  if (!name) {
    return;
  }
  const frame = page.mainFrame;
  const title = page.getTitle();
  const live = () =>
    site.window === owner &&
    !owner.isDestroyed() &&
    !page.isDestroyed() &&
    page.mainFrame === frame &&
    !page.isLoadingMainFrame() &&
    page.getTitle() === title &&
    pageName(page, site.data) === name;
  return bindCalendar(win, owner, page, { origin, title, name, live }, site.data);
}

function bindCalendar(win, owner, page, snapshot, data) {
  const { origin, title, name, live } = snapshot;
  const company = { title, id: undefined };
  let disposed = false;
  const current = async () => {
    const id = company.id && !disposed && live() && (await verifiedCompany(page, origin));
    if (!id || id !== company.id || !live() || disposed) {
      company.id = undefined;
      return false;
    }
    return true;
  };
  const link = new Subscription(origin, learner(page, origin, company, current), (url) =>
    clipboard.writeText(url),
  );
  const unwatch = watchOwner(win, owner, link);
  const ready = verifiedCompany(page, origin).then((id) => {
    if (id && !disposed && live() && consistentName(data, id, name)) {
      company.id = id;
      return name;
    }
  });
  return {
    link,
    current,
    ready,
    dispose() {
      disposed = true;
      unwatch();
    },
  };
}

function consistentName(data, id, name) {
  if (!data.publicName || !data.homeId) {
    return true;
  }
  return (id === data.homeId) === (name === data.name);
}

async function verifiedCompany(page, origin) {
  try {
    const url = origin + '/learner-api/me/calendar-link';
    const [cookies, id] = await Promise.all([
      page.session.cookies.get({ url, name: 'lms_company' }),
      pageCompany(page),
    ]);
    if (cookies.length === 1 && cookies[0].value === id) {
      return id;
    }
  } catch {
    return;
  }
}

function watchOwner(win, owner, link) {
  const cookies = pageOf(owner).session.cookies;
  const close = () => {
    if (!win.isDestroyed()) {
      win.destroy();
    }
  };
  function changed(_event, cookie, cause, removed) {
    if (
      removed &&
      (cookie.name === 'lms_company' ||
        (cookie.name === 'lms_refresh_token' && cause !== 'overwrite'))
    ) {
      close();
    }
  }
  const navigate = (event) => {
    if (event.isMainFrame && !event.isSameDocument) {
      close();
    }
  };
  pageOf(owner).on('did-start-navigation', navigate);
  cookies.on('changed', changed);
  owner.once('closed', close);
  function dispose() {
    win.off('closed', dispose);
    link.close();

    owner.off('closed', close);
    cookies.off('changed', changed);
    if (!owner.isDestroyed()) {
      pageOf(owner).off('did-start-navigation', navigate);
    }
  }
  win.once('closed', dispose);
  return dispose;
}

let sites, openSettings;
function addressOf(win) {
  return [...sites].find(([, site]) => site === win)?.[0];
}
export const calendarMenu = {
  id: 'calendar',
  label: 'Calendar…',
  enabled: false,
  click: (_item, win) => {
    if (addressOf(win)) {
      openSettings(addressOf(win));
    }
  },
};

export function registerCalendar(windows, show) {
  openSettings = show;
  sites = windows;
  app.on('browser-window-focus', (_event, win) => {
    Menu.getApplicationMenu().getMenuItemById(calendarMenu.id).enabled = Boolean(addressOf(win));
  });
}
