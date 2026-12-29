import { Monitor } from '../monitor.mjs';

// Let the first poll verify the restarted reminder within the test timeout.
const resume = Monitor.prototype.resume;
Monitor.prototype.resume = function () {
  this.actions.random = () => 0;
  resume.call(this);
};
await import('../../main.mjs');
