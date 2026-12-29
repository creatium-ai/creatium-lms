import assert from 'node:assert/strict';
import electron from 'electron';

// Outside Electron, the package exports the binary path for Playwright.
assert.equal(typeof electron, 'string');
export const executablePath = String(electron);

/** @param {import('node:net').Server} server */
export function port(server) {
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  return address.port;
}
