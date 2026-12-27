import path from 'node:path';
import process from 'node:process';
import { app } from 'electron';
import { startupControl } from './startup.mjs';
import { localAction, notifications, panel } from './panels.mjs';

const file = path.join(import.meta.dirname, 'preferences');
export function preferences(actions) {
  const startup = startupControl(app, process.platform, process.execPath);
  const host = {};
  const handle = (name, action) => localAction('desktop-' + name, file + '.html', action);
  handle('preferences', () => ({
    startup: startup.read(),
    supported: startup.supported,
    addresses: actions.addresses(),
  }));
  handle('startup', (_host, value) => startup.set(value));
  handle('add', () => actions.add());
  handle('remove', (_host, address) => actions.remove(address));
  handle('editor', (_host, address) => {
    const site = actions.find(address);
    if (site) {
      notifications(site);
    }
  });
  return () => panel(host, 'settings', 'Settings', file, { width: 540, height: 540 });
}
