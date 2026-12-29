import { expect, test } from '../../../fixtures/test';
import { showKeycloakPage } from '../../../helpers/keycloak-page';

/** What company-look.js puts on the page until the company's look is there. */
const WAITING = 'lms-company-waiting';

test('the branded sign-in button darkens on hover', async ({ page }) => {
  await showKeycloakPage(page, '<button class="pf-v5-c-button pf-m-primary">Sign in</button>');
  await page.evaluate(() => {
    document.documentElement.classList.add('lms-company-colors');
    document.documentElement.style.setProperty('--lms-teal', '#656565');
  });
  const button = page.getByRole('button', { name: 'Sign in' });
  await expect(button).toHaveCSS('color', 'rgb(255, 255, 255)');
  await button.hover();
  const red = await button.evaluate((element) => {
    const context = document.createElement('canvas').getContext('2d')!;
    context.fillStyle = getComputedStyle(element).backgroundColor;
    context.fillRect(0, 0, 1, 1);
    return context.getImageData(0, 0, 1, 1).data[0];
  });
  expect(red).toBeLessThan(0x65);
});

test('a slow company look does not keep the form away', async ({ page }) => {
  await showKeycloakPage(page, '<label>Password <input></label>');
  await page.evaluate((name) => document.documentElement.classList.add(name), WAITING);

  const card = page.locator('.pf-v5-c-login__container');
  await expect(card).toHaveCSS('opacity', '1', { timeout: 1500 });
  await expect(page.getByLabel('Password')).toBeVisible();
  // Another logo than the company's own is not shown first.
  await expect(page.locator('#kc-header-wrapper b')).toBeHidden();
});
