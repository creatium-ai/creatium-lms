import { execFileSync } from 'node:child_process';
import process from 'node:process';
import timers from 'node:timers';

export async function within(name, operation, timeout = 10000) {
  let timer;
  const limit = new Promise((_, reject) => {
    timer = timers.setTimeout(() => reject(new Error('Timed out waiting for ' + name)), timeout);
  });
  try {
    return await Promise.race([operation, limit]);
  } finally {
    timers.clearTimeout(timer);
  }
}

function stop(child) {
  if (process.platform === 'win32') {
    // Playwright starts Electron through a shell on Windows.
    execFileSync('taskkill.exe', ['/PID', String(child.pid), '/T', '/F'], {
      windowsHide: true,
      timeout: 5000,
    });
  } else {
    child.kill('SIGKILL');
  }
}

export async function closeApp(app, forceStop = stop) {
  const child = app.process();
  try {
    await within('Electron to close', app.close(), 15000);
  } catch (error) {
    if (child.exitCode === null && child.signalCode === null) {
      try {
        forceStop(child);
      } catch {
        // It closed by itself in the meantime. The first error below says what went wrong.
      }
    }
    throw error;
  }
}
