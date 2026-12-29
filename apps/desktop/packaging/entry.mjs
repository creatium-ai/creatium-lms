import { app } from 'electron';
import { realpathSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import process from 'node:process';
import { testProduct } from './product.mjs';

for (const option of [
  'remote-debugging-port',
  'remote-debugging-pipe',
  'inspect',
  'inspect-brk',
  'no-sandbox',
  'disable-web-security',
  'ignore-certificate-errors',
]) {
  app.commandLine.removeSwitch(option);
}
if (process.platform === 'win32') {
  app.setAppUserModelId(testProduct.id);
}
if (app.name === testProduct.name && process.argv.includes('--sample-lesson')) {
  await import('./sample.mjs');
}
// Windows can give the portable launcher an 8.3 TEMP path. Chromium expands
// it for file URLs. Use the same canonical directory for every trusted page
// and its preload, keeping the strict IPC sender checks unchanged.
const resources = realpathSync.native(process.resourcesPath);
await import(pathToFileURL(join(resources, 'app.asar', 'desktop', 'main.mjs')).href);
