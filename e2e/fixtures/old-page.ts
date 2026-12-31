import type { Page } from '@playwright/test';
import { expect, test as base } from './learner';

/** What the browser says of an action or a script that the server no longer has. */
const EXPECTED: readonly RegExp[] = [
  /^HTTP 409: /,
  /^console error: Failed to load resource: .*(409|net::ERR_FAILED)/,
  /^console error: Refused to execute script from '[^']+\/_next\/static\/chunks\//,
  /^request failed: \S+\/_next\/static\/chunks\/\S+ \(net::ERR_FAILED\)$/,
  // The answer to a refused action is not read to its end.
  /^request failed: \S+\/(admin|settings)\S* \(net::ERR_ABORTED\)$/,
];

/** `test` with a page that may be refused as one from before an update is, and by nothing else. */
export const test = base.extend<{ oldPage: Page }>({
  oldPage: async ({ pageExpecting }, use) => use(await pageExpecting(EXPECTED)),
});

export { expect };
