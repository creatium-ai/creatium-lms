import { expect, test } from '@playwright/test';
import { fileURLToPath } from 'node:url';

// Keycloak owns this POST, not the Next app. Use its actual theme script with the
// minimal form contract here. The install suite exercises the server and email.
const asset = (name: string) =>
  fileURLToPath(
    new URL('../../../../deploy/keycloak/themes/open-lms/login/resources/' + name, import.meta.url),
  );

test.beforeEach(async ({ page }) => {
  await page.clock.install();
  await page.setContent(`<form id="lms-code-form">
    <label for="code">Code</label><span class="pf-v5-c-form-control"><input id="code" name="code">
      <span class="pf-v5-c-form-control__utilities" aria-hidden="true">!</span></span>
    <span class="pf-v5-c-form__helper-text">Check the newest code</span>
    <button id="kc-login">Sign in</button></form>
    <form id="lms-code-more" data-remaining="589" data-validity="600">
      <span id="lms-expiry" data-expires="Code expires in" data-expired="Code expired"></span>
      <button id="lms-resend" data-wait="Resend code in">Resend code</button>
      <button id="lms-change-email">Use a different email</button></form>`);
  await page.evaluate(() => {
    document.querySelector('form')!.onsubmit = (event) => {
      event.preventDefault();
      const body = document.body;
      body.dataset.calls = String(Number(body.dataset.calls ?? 0) + 1);
    };
  });
  await page.addStyleTag({ path: asset('css/email-code.css') });
  await page.addScriptTag({ path: asset('js/email-code.js') });
});

test('all six slots have Maker boundaries and only the active slot has a focus ring', async ({
  page,
}) => {
  await page.addStyleTag({ path: asset('css/open-lms.css') });
  await page.locator('#code').focus();
  const slots = page.locator('.lms-digits span');
  await expect(slots).toHaveCount(6);
  await expect(slots.first()).toHaveCSS('border-color', 'rgb(16, 81, 90)');
  await expect(slots.last()).toHaveCSS('border-color', 'rgb(148, 139, 120)');
  await page.locator('#code').fill('12');
  await expect(slots.first()).toHaveCSS('border-color', 'rgb(148, 139, 120)');
  await expect(slots.nth(2)).toHaveCSS('border-color', 'rgb(16, 81, 90)');
});

test('enhanced code keeps the error message and hides the duplicate status icon', async ({
  page,
}) => {
  await expect(page.locator('.pf-v5-c-form-control__utilities')).toBeHidden();
  await expect(page.getByText('Check the newest code')).toBeVisible();
});

test('Maker feedback stays out of learner themes', async ({ page }) => {
  await page.evaluate(() => {
    const link = document.createElement('link');
    link.href = 'https://example.org/learner/learner.css';
    document.body.append(link);
  });
  const back = page.locator('#lms-change-email');
  await back.hover();
  await expect(back).toHaveCSS('background-image', 'none');
});

test('Maker back action has keyboard focus, hover and pressed feedback', async ({ page }) => {
  const back = page.locator('#lms-change-email');
  await page.getByLabel('Code').focus();
  await page.keyboard.press('Tab');
  await expect(back).toBeFocused();
  await expect(back).toHaveCSS('outline-offset', '2px', { timeout: 1000 });
  await expect(back).toHaveCSS('outline-color', 'rgb(16, 81, 90)');
  await expect(back).toHaveCSS('transition-duration', '0.15s, 0.15s, 0.15s');
  await back.hover();
  await expect(back).toHaveCSS('background-image', /252, 249, 243/);
  await page.mouse.down();
  await expect(back).toHaveCSS('box-shadow', /inset/);
  await page.mouse.move(0, 0);
  await page.mouse.up();
});

test('reload keeps the server lifetime and only the remaining resend delay', async ({ page }) => {
  const resend = page.locator('#lms-resend');
  await expect(resend).toBeDisabled({ timeout: 1000 });
  await expect(resend).toHaveText('Resend code in 0:19');
  await expect(page.locator('#lms-expiry')).toHaveText('Code expires in 9:49');
  await page.clock.fastForward(19000);
  await expect(resend).toBeEnabled();
  await expect(resend).toHaveText('Resend code');
  await page.clock.fastForward(570000);
  await expect(page.locator('#lms-expiry')).toHaveText('Code expired');
  await expect(page.getByLabel('Code')).toBeDisabled();
});

test('one accessible field, six boxes, one submit only on the final digit', async ({ page }) => {
  const code = page.getByLabel('Code');
  await expect(page.locator('.lms-digits span')).toHaveCount(6);
  await code.pressSequentially('01234');
  await expect(page.locator('body')).not.toHaveAttribute('data-calls');
  await code.press('Backspace');
  await code.pressSequentially('56');
  await expect(code).toHaveValue('012356');
  await expect(page.locator('body')).toHaveAttribute('data-calls', '1');
  await expect(page.locator('.lms-digits')).toHaveText('012356');
});
test('formatted codes keep leading zeroes; malformed text cannot submit a partial match', async ({
  page,
}) => {
  const code = page.getByLabel('Code');
  await code.fill('1234567');
  await expect(page.locator('body')).not.toHaveAttribute('data-calls');
  await code.fill('012 345');
  await expect(code).toHaveValue('012345');
  await expect(page.locator('body')).toHaveAttribute('data-calls', '1');
});
