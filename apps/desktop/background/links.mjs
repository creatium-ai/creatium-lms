import { confirmSetup, setupLink, windowsHome } from '../provision.mjs';
import process from 'node:process';
import { app, dialog, shell } from 'electron';
import { emailLink, fromArguments } from './link.mjs';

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
  return (actions) => {
    if (
      app.isPackaged &&
      !process.argv.includes('--sample-lesson') &&
      !process.argv.includes('--hidden') &&
      !process.env.PORTABLE_EXECUTABLE_FILE
    ) {
      app.setAsDefaultProtocolClient('yourlms');
    }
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

export function shortcut(args) {
  return args.find((arg) => /^--lms-id=/i.test(arg));
}

async function dispatchLaunch(args, portable, actions) {
  const raw = fromArguments(args);
  if (raw) {
    const address = setupLink(raw, !app.isPackaged);
    if (address) {
      if (!actions.addresses().length) {
        void actions.open();
      }
      return confirmSetup(address, (options) => dialog.showMessageBox(options), actions.connect);
    }
    if (!emailLink(raw, actions.addresses()) && !actions.addresses().length) {
      return actions.open();
    }
    return follow(raw, actions);
  }
  const link = shortcut(args);
  if (link) {
    return actions.shortcut(link.slice('--lms-id='.length));
  }
  if (app.isPackaged && process.platform === 'win32') {
    const address = windowsHome(process.execPath, portable);
    if (address) {
      return actions.connect(address);
    }
  }
  return actions.open();
}

async function follow(raw, actions) {
  const target = emailLink(raw, actions.addresses());
  if (!target || (await actions.visit(target))) {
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
