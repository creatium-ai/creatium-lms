import { join } from 'node:path';
import process from 'node:process';
import { setInterval } from 'node:timers';
import { app, dialog } from 'electron';
import { updateCache } from './cache.mjs';
import { nativeInstaller, verifyInstallation } from './publisher.mjs';
import { startUpdates } from './rules.mjs';

// Replaced only in a reviewed, signed release. No environment variable,
// command line, web page or Test artifact can opt into this channel.
const release = null;

function platformFor(os, arch) {
  if (os === 'win32' && arch === 'x64') {
    return 'windows';
  }
  if (os === 'darwin' && arch === 'arm64') {
    return 'apple';
  }
  if (os === 'darwin' && arch === 'x64') {
    return 'intel';
  }
  return null;
}

async function restartNow(version) {
  const { response } = await dialog.showMessageBox({
    type: 'info',
    message: 'Your LMS ' + version + ' is ready',
    detail: 'Restart to install it, or keep working and update next time you open the app.',
    buttons: ['Restart now', 'Later'],
    defaultId: 1,
    cancelId: 1,
  });
  return response === 0;
}

function every(interval, fn) {
  const timer = setInterval(fn, interval);
  timer.unref();
  app.once('before-quit', () => timer.close());
}

export async function checkUpdates() {
  const platform = platformFor(process.platform, process.arch);
  if (!release || !app.isPackaged || !platform) {
    return false;
  }
  const config = { ...release, platform };
  try {
    await verifyInstallation(config, app.getVersion());
  } catch {
    return false;
  }
  const cache = updateCache({
    config,
    current: app.getVersion(),
    folder: join(app.getPath('userData'), 'updates'),
    ...nativeInstaller(app, config),
  });
  // The previous installer can still be in use until the new app starts.
  await cache.cleanup().catch(() => {});
  return startUpdates({ ...cache, restartNow, every });
}
