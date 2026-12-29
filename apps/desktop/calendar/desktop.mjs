import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import { URL } from 'node:url';
import { app, Menu, clipboard, dialog, shell } from 'electron';
import { pageOf } from '../chrome/page.mjs';
import { learningTime } from './event.mjs';
import { Subscription, learner } from './link.mjs';

export async function download(win, fields) {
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
  const origin = new URL(site.data.address).origin;
  const link = new Subscription(origin, learner(pageOf(owner), origin), (url) =>
    clipboard.writeText(url),
  );
  return watchOwner(win, owner, link);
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
  return { link, dispose };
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
  const item = Menu.getApplicationMenu().getMenuItemById(calendarMenu.id);
  app.on('browser-window-focus', (_event, win) => {
    item.enabled = Boolean(addressOf(win));
  });
}
