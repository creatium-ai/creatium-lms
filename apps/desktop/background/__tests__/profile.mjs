import { join } from 'node:path';
import { app, dialog } from 'electron';
import { Background } from '../desktop.mjs';
import { today } from '../panels.mjs';

Object.assign(dialog, {
  messages: [],
  detail: undefined,
  async showMessageBox(...args) {
    this.messages.push(args.at(-1).message);
    this.detail = args.at(-1).detail;
    return { response: 0 };
  },
});

// Load the fixture profile while keeping hidden windows and temporary sessions.
const start = Background.prototype.start;
Background.prototype.start = function () {
  start.call(this, join(app.getPath('userData'), 'background.json'));
  Object.assign(app, {
    testLabels: () => this.labels(),
    activeMonitor: () => this.active().monitor,
    showToday: () => today(this.active()),
  });
};
await import('../../main.mjs');
