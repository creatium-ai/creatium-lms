import type { Locator } from '@playwright/test';
import { expect, test } from '../../../fixtures/test';
import { expectNoA11yViolations } from '../../../helpers/a11y';
import { noMockApi } from '../../../helpers/mock-api';
import { INVITE_TOKENS } from '../../../mock-api/invite-tokens';
import { InvitePage } from '../../../pages/invite-page';

test.skip(noMockApi, 'uses the code and the invite of the mock API');

const SHORTEST = 'Use at least 8 characters.';

const lookOf = (line: Locator) =>
  line.evaluate((words) => {
    const { color, fontSize, fontWeight, lineHeight } = getComputedStyle(words);
    return { color, fontSize, fontWeight, lineHeight };
  });

test('a refused password looks the same at sign-up, on an invite and on "Your account"', async ({
  page,
  signInAs,
}) => {
  const password = page.getByLabel('New password', { exact: true });
  const line = page.getByText(SHORTEST);

  await page.goto('/sign-up');
  await page.getByLabel('Company name').fill('Cedar Works');
  await page.getByLabel('Work email').fill('lea@example.org');
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByLabel('Code', { exact: true }).fill('015237');
  await password.fill('short');
  await page.getByRole('button', { name: 'Save password' }).click();
  await expect(password).toHaveAttribute('aria-invalid', 'true');
  const atSignUp = await lookOf(line);
  await expectNoA11yViolations(page);

  const invite = new InvitePage(page);
  await invite.openLink(INVITE_TOKENS.password);
  await invite.password.fill('short');
  await invite.joinButton.click();
  await expect(invite.password).toHaveAttribute('aria-invalid', 'true');
  const onInvite = await lookOf(line);
  await expectNoA11yViolations(page);

  await signInAs('admin');
  await page.goto('/admin/settings/account?password=1');
  await password.fill('short');
  await page.getByRole('button', { name: 'Save password' }).click();
  await expect(password).toHaveAttribute('aria-invalid', 'true');
  const onAccount = await lookOf(line);
  expect({ atSignUp, onInvite }).toEqual({ atSignUp: onAccount, onInvite: onAccount });
});
