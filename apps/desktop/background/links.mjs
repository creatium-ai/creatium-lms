import { confirmSetup, setupLink, shortcut, windowsLaunch } from '../provision.mjs';
import process from 'node:process';
import { URL } from 'node:url';
import { app, dialog, shell } from 'electron';
import { emailLink, fromArguments } from './link.mjs';

function registerProtocol() {
  if (
    app.isPackaged &&
    !process.argv.includes('--sample-lesson') &&
    !process.argv.includes('--hidden') &&
    !process.env.PORTABLE_EXECUTABLE_FILE
  ) {
    app.setAsDefaultProtocolClient('yourlms');
  }
}

// macOS can issue open-url before ready. Windows passes the link to either
// the initial process or the one already holding the profile lock.
export function installLinks() {
  let dispatch;
  const queue = [];
  const receive = (args, portable = undefined) => {
    if (dispatch) {
      void dispatch(args, portable);
    } else {
      queue.push({ args, portable });
    }
  };
  app.on('open-url', (event, raw) => {
    event.preventDefault();
    receive([raw]);
  });
  app.on('second-instance', (_event, args, _cwd, extra) => {
    const portable =
      extra && typeof extra === 'object' && 'portable' in extra ? extra.portable : undefined;
    receive(args, portable);
  });
  return (actions, build) => {
    actions.buildOrigin = URL.parse(build)?.origin;
    registerProtocol();
    dispatch = (args, portable) => dispatchLaunch(args, portable, actions);
    const initial = fromArguments(process.argv) || shortcut(process.argv);
    if (initial) {
      queue.unshift({ args: process.argv, portable: undefined });
    }
    for (const { args, portable } of queue) {
      void dispatch(args, portable);
    }
    return Boolean(initial || queue.length);
  };
}

export async function openAddress(actions, home) {
  if (await openCompany(actions, home.address ?? home, actions.buildOrigin)) {
    home.used?.();
  }
}

async function openCompany(actions, address, buildOrigin = undefined) {
  const site = actions.find(address);
  if (site) {
    await actions.openHome(site);
    return true;
  }
  if (buildOrigin === new URL(address).origin) {
    await actions.connect(address);
    return true;
  }
  const pending = (actions.confirmations ??= new Set());
  if (pending.has(address)) {
    return;
  }
  pending.add(address);
  try {
    const ask = (options) => dialog.showMessageBox(options);
    const opened = await confirmSetup(address, ask, (home) => actions.connect(home));
    if (!opened) {
      actions.select();
    }
    return opened;
  } finally {
    pending.delete(address);
  }
}

function openLink(raw, actions) {
  const address = setupLink(raw, !app.isPackaged);
  if (address) {
    return openCompany(actions, address);
  }
  return actions.addresses().length ? follow(raw, actions) : actions.open();
}

async function dispatchLaunch(args, portable, actions) {
  const raw = fromArguments(args);
  if (raw) {
    return openLink(raw, actions);
  }
  const link = shortcut(args);
  if (link) {
    const id = link.slice('--lms-id='.length);
    const saved = actions.data.sites.find((entry) => entry.partition === id);
    const site = saved && actions.find(saved.address);
    return site ? actions.openHome(site) : false;
  }
  if (app.isPackaged && process.platform === 'win32') {
    const home = windowsLaunch(process.execPath, portable);
    if (home) {
      return openAddress(actions, home);
    }
  }
  return actions.open();
}

async function follow(raw, actions) {
  const target = emailLink(raw, actions.addresses());
  if (!target || (await actions.open(actions.find(target.address), target.route))) {
    return;
  }
  if (!emailLink(raw, actions.addresses())) {
    return;
  }
  const { response } = await dialog.showMessageBox({
    message: 'Could not open this page in ' + app.name + '.',
    detail: target.href,
    buttons: ['Cancel', 'Open in browser'],
    defaultId: 0,
    cancelId: 0,
  });
  if (response === 1 && emailLink(raw, actions.addresses())?.href === target.href) {
    await shell
      .openExternal(target.href)
      .catch(() => dialog.showErrorBox(app.name, 'Could not open your browser.'));
  }
}
