import { app } from 'electron';
import process from 'node:process';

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
  app.setAppUserModelId('org.openlms.yourlms.test');
}
if (process.argv.includes('--sample-lesson')) {
  await import('./sample.mjs');
}
await import('../main.mjs');
