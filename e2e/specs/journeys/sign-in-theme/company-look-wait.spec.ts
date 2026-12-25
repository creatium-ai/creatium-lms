import { expect, test } from '../../../fixtures/test';
import { showKeycloakPage } from '../../../helpers/keycloak-page';

/** What company-look.js puts on the page until the company's look is there. */
const WAITING = 'lms-company-waiting';

test('a slow company look does not keep the form away', async ({ page }) => {
  await showKeycloakPage(page, '<label>Password <input></label>');
  await page.evaluate((name) => document.documentElement.classList.add(name), WAITING);

  const card = page.locator('.pf-v5-c-login__container');
  await expect(card).toHaveCSS('opacity', '1', { timeout: 1500 });
  await expect(page.getByLabel('Password')).toBeVisible();
  // Another logo than the company's own is not shown first.
  await expect(page.locator('#kc-header-wrapper b')).toBeHidden();
});
