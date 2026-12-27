import { join } from 'node:path';
import { app } from 'electron';
import { Background } from '../desktop.mjs';

// Load the fixture profile while keeping hidden windows and temporary sessions.
const start = Background.prototype.start;
Background.prototype.start = function () {
  start.call(this, join(app.getPath('userData'), 'background.json'));
};
await import('../../main.mjs');
