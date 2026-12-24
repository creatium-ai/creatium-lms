import { atEverySize } from '../../../helpers/every-size';
import { test, expect } from '../../../fixtures/test';

import { expectNoA11yViolations } from '../../../helpers/a11y';

test('an IT admin changes login options and checks setup help', async ({ page, signInAs }) => {
  test.slow();
  await signInAs('it-admin');
  await page.goto('/admin/settings/sign-in');
  await page.waitForFunction(() => document.cookie.includes('lms_shell_layout='));
  const password = page.getByRole('switch', { name: 'Email and password' });
  const emailCode = page.getByRole('switch', { name: 'Email code' });
  const mfa = page.getByRole('switch', { name: 'Authenticator app' });
  const help = page.getByRole('button', { name: 'How to connect Company SSO' });
  await expect(password).toBeChecked();
  await expect(mfa).toBeChecked();
  await password.click();
  await expect(page.getByRole('main').getByRole('alert')).toContainText('authenticator');
  await expect(password).toBeChecked();
  await mfa.click();
  await expect(mfa).not.toBeChecked();
  const badges = page.getByText(/^(Not )?Connected$/i);
  await expect(badges).toHaveCount(3);
  for (const badge of await badges.all()) {
    await expect(badge.locator('..')).toHaveCSS('height', '20px', { timeout: 2000 });
  }
  await password.click();
  await expect(page.getByRole('main').getByRole('alert')).toContainText('at least one');
  await emailCode.focus();
  await emailCode.press('Space');
  await expect(emailCode).toBeChecked();
  await expect(emailCode).toBeFocused();
  await password.focus();
  await password.press('Space');
  const confirm = page.getByRole('alertdialog');
  await expect(confirm).toContainText('private window');
  await page.keyboard.press('Escape');
  await expect(password).toBeFocused();
  await expect(password).toBeChecked();
  await password.press('Space');
  await confirm.getByRole('button', { name: 'Turn off passwords' }).click();
  await expect(password).not.toBeChecked();
  await expect(password).toBeFocused();
  await page.reload();
  await expect(mfa).not.toBeChecked();
  await expect(emailCode).toBeChecked();
  await expect(password).not.toBeChecked();
  await expect(page.getByRole('switch', { name: 'Company SSO' })).toBeDisabled();
  await help.click();
  const dialog = page.getByRole('dialog', { name: 'Connect company SSO' });
  await expect(dialog).toBeVisible();
  await expectNoA11yViolations(page);
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(help).toBeFocused();
  await atEverySize(page, async () => {
    await expect(emailCode).toBeVisible();
  });
});
