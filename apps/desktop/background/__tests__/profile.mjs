import { join } from 'node:path';
import { app, dialog } from 'electron';
import { Background } from '../desktop.mjs';
import { today } from '../panels.mjs';

dialog.messages = [];
dialog.showMessageBox = async (...args) => {
  dialog.messages.push(args.at(-1).message);
  dialog.detail = args.at(-1).detail;
  return { response: 0 };
};

// Load the fixture profile while keeping hidden windows and temporary sessions.
const start = Background.prototype.start;
Background.prototype.start = function () {
  start.call(this, join(app.getPath('userData'), 'background.json'));
  app.activeMonitor = () => this.active().monitor;
  app.showToday = () => today(this.active());
};
await import('../../main.mjs');
