import { linkScheme } from '../packaging/product.mjs';
import process from 'node:process';
import { app, dialog, shell } from 'electron';
import { emailLink, fromArguments } from './link.mjs';

// macOS can issue open-url before ready. Windows passes the link to either
// the initial process or the one already holding the profile lock.
export function installLinks() {
  let dispatch;
  let initial = fromArguments(process.argv);
  app.on('open-url', (event, raw) => {
    event.preventDefault();
    if (dispatch) {
      void dispatch(raw);
    } else {
      initial = raw;
    }
  });
  app.on('second-instance', (_event, args) => {
    const raw = fromArguments(args);
    if (dispatch) {
      void dispatch(raw);
    } else {
      initial = raw;
    }
  });
  return (actions) => {
    if (
      app.isPackaged &&
      !process.argv.includes('--hidden') &&
      !process.env.PORTABLE_EXECUTABLE_FILE
    ) {
      app.setAsDefaultProtocolClient(linkScheme);
    }
    dispatch = (raw) => (raw ? follow(raw, actions) : actions.open());
    if (!initial) {
      return false;
    }
    void dispatch(initial);
    return true;
  };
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
