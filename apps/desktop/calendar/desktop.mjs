import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL, URL } from 'node:url';
import { app, Menu, clipboard, dialog, shell } from 'electron';
import { localWindow, reveal } from '../windows.mjs';
import { learningTime } from './event.mjs';
import { Subscription, learner } from './link.mjs';

const local = path.join(import.meta.dirname, 'calendar.html');
const panels = new WeakMap();

async function download(win, fields) {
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

function connect(win, owner, origin) {
  const page = win.webContents;
  const link = new Subscription(origin, learner(owner.webContents, origin), (url) =>
    clipboard.writeText(url),
  );
  const allowed = (event) =>
    event.sender === page &&
    event.senderFrame === page.mainFrame &&
    event.senderFrame.url === pathToFileURL(local).href;
  page.ipc.handle('calendar-link', (event, action) => allowed(event) && link.act(action));
  page.ipc.handle('learning-time', (event, fields) => allowed(event) && download(win, fields));
  watchOwner(win, owner, link);
}

function watchOwner(win, owner, link) {
  const cookies = owner.webContents.session.cookies;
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
  owner.webContents.on('did-start-navigation', navigate);
  cookies.on('changed', changed);
  owner.once('closed', close);
  win.once('closed', () => {
    link.close();
    panels.delete(owner);
    owner.off('closed', close);
    cookies.off('changed', changed);
    if (!owner.isDestroyed()) {
      owner.webContents.off('did-start-navigation', navigate);
    }
  });
}

function open(owner, address) {
  if (!address || owner.isDestroyed()) {
    return;
  }
  if (panels.has(owner)) {
    return reveal(panels.get(owner));
  }
  const win = localWindow('Calendar', path.join(import.meta.dirname, 'calendar.cjs'), {
    parent: owner,
    width: 590,
    height: 710,
    minWidth: 330,
    minHeight: 350,
  });
  panels.set(owner, win);
  win.setMenuBarVisibility(false);
  connect(win, owner, new URL(address).origin);
  void win.loadFile(local);
}

let sites;
function addressOf(win) {
  return [...sites].find(([, site]) => site === win)?.[0];
}
export const calendarMenu = {
  id: 'calendar',
  label: 'Calendar…',
  enabled: false,
  click: (_item, win) => open(win, addressOf(win)),
};

export function registerCalendar(windows) {
  sites = windows;
  const item = Menu.getApplicationMenu().getMenuItemById(calendarMenu.id);
  app.on('browser-window-focus', (_event, win) => {
    item.enabled = Boolean(addressOf(win));
  });
}
