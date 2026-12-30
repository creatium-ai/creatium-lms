import { Buffer } from 'node:buffer';
import { clearTimeout, setTimeout } from 'node:timers';
import { fromPage } from './frame.mjs';
import { join } from 'node:path';

// Re-encode only inside the sandboxed local bar. No remote renderer gets IPC.
export function convertPicture(bar, type, bytes) {
  return new Promise((resolve) => {
    const finish = (png = undefined) => {
      clearTimeout(timer);
      bar.ipc.removeListener('icon-png', answer);
      resolve(png);
    };
    const answer = (event, png) => {
      if (fromPage(event, bar, join(import.meta.dirname, 'bar.html'))) {
        finish(png && Buffer.from(png));
      }
    };
    const timer = setTimeout(finish, 3000);
    bar.ipc.on('icon-png', answer);
    bar.send('icon-decode', type, bytes);
  });
}
