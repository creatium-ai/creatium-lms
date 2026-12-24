import { spawn } from 'node:child_process';
import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import process from 'node:process';
import { createInterface } from 'node:readline';
import { MOCK_API_PORT } from '../mock-api/personas';
import { test as base } from './test';

const WEB = new URL('../../apps/web/', import.meta.url);
const ISSUER = `http://localhost:${MOCK_API_PORT}/realms/lms`;

interface Install {
  web: string;
  api: string;
}

/** Let the OS pick a free port. Next prints the address once it is listening. */
async function webAddress(stdout: NodeJS.ReadableStream): Promise<string> {
  for await (const line of createInterface({ input: stdout })) {
    const address = line.match(/http:\/\/127\.0\.0\.1:\d+/);
    if (address) {
      return address[0];
    }
  }
  throw new Error('Next exited before it announced its address');
}

// The web server remembers "done" for life, even across browser contexts. Each test starts
// the already built app with its own empty install. Only the sign-in provider is shared.
export const test = base.extend<{ install: Install }>({
  install: async ({ baseURL }, use) => {
    // CI lists specs before the contracts used by the mock are built.
    const { firstAdminApi } = await import('../mock-api/first-admin');
    await using server = firstAdminApi().listen(0, '127.0.0.1');
    await once(server, 'listening');
    const api = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    const web = spawn(
      process.execPath,
      ['node_modules/next/dist/bin/next', 'start', '-H', '127.0.0.1', '-p', '0'],
      {
        cwd: WEB,
        stdio: ['ignore', 'pipe', 'inherit'],
        env: {
          ...process.env,
          API_BASE_URL: api,
          OIDC_ISSUER: ISSUER,
          OIDC_INTERNAL_ISSUER: ISSUER,
          LMS_WEB_URL: baseURL,
        },
      },
    );
    try {
      await use({ web: await webAddress(web.stdout), api });
    } finally {
      if (web.kill()) {
        await once(web, 'exit');
      }
    }
  },
});

export { expect } from './test';
