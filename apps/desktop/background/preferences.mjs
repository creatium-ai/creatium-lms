import path from 'node:path';
import process from 'node:process';
import { app, dialog } from 'electron';
import { deviceQuestion, saveAnswer } from '../permissions.mjs';
import { startupControl } from './startup.mjs';
import { localAction, notifications, panel } from './panels.mjs';

const file = path.join(import.meta.dirname, 'preferences');
function deviceSettings(actions, label) {
  const { devices, toolDevices } = actions.find(label.address).data;
  return { ...label, devices, toolDevices };
}

export function preferences(actions) {
  const startup = startupControl(
    app,
    process.platform,
    process.execPath,
    process.env.PORTABLE_EXECUTABLE_FILE,
  );
  const host = {};
  const handle = (name, action) => localAction('desktop-' + name, file + '.html', action);
  handle('preferences', () => ({
    startup: startup.read(),
    supported: startup.supported,
    addresses: actions.labels().map((label) => deviceSettings(actions, label)),
  }));
  handle('device', async (host, address, device, tool) => {
    const site = actions.find(address);
    if (tool !== undefined && !Object.hasOwn(site?.data.toolDevices ?? {}, tool)) {
      throw new Error('Unknown lesson tool');
    }
    if (site) {
      const question = deviceQuestion(tool ?? address, device, true);
      const { response } = await dialog.showMessageBox(host.settings, question);
      if (site === actions.find(address)) {
        saveAnswer(site.data, device, response, actions.commit, tool);
      }
    }
  });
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
