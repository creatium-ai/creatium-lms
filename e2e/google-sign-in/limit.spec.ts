import { expect, test } from '@playwright/test';
import { sendCompany } from './world';

// Runs on the same install, started again with COMPANY_SIGN_UP_CONFIRMS_PER_IP=2.
test('the last step of a sign-up counts tries from one address', async () => {
  const old = `eA.${'A'.repeat(43)}`;
  const statuses: number[] = [];
  for (let count = 0; count < 3; count += 1) {
    statuses.push((await sendCompany(old, 'limit-works')).status);
  }
  expect(statuses).toEqual([400, 400, 429]);
});
