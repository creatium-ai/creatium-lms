import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';

export function sampleProfile(app) {
  const folder = mkdtempSync(join(app.getPath('temp'), 'lms-sample-'));
  app.once('quit', () => {
    try {
      rmSync(folder, { recursive: true, force: true, maxRetries: 3 });
    } catch {
      // Windows may still have Chromium cache files open at exit.
    }
  });
  app.setPath('userData', folder);
  app.setPath('sessionData', folder);
}
