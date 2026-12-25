import { expect, test } from '../../../fixtures/test';
import { showKeycloakPage } from '../../../helpers/keycloak-page';

const NONE = 'rgba(0, 0, 0, 0)';

/** Keycloak's page for a new person's name, with its message as it draws one. */
const page = (kind: string): string => `
  <div class="pf-v5-c-alert ${kind}">
    <div class="pf-v5-c-alert__icon">!</div>
    <span class="pf-v5-c-alert__title">Something to read</span>
  </div>
  <form id="kc-update-profile-form"></form>`;

test('the line that asks for a name does not look like a warning, and an error has its box', async ({
  page: browser,
}) => {
  const message = browser.locator('.pf-v5-c-alert');
  const icon = browser.locator('.pf-v5-c-alert__icon');

  await showKeycloakPage(browser, page('pf-m-warning'));
  await expect(message).toHaveCSS('background-color', NONE);
  await expect(message).toHaveCSS('border-top-width', '0px');
  await expect(icon).toBeHidden();

  await showKeycloakPage(browser, page('pf-m-danger'));
  await expect(message).not.toHaveCSS('background-color', NONE);
  await expect(message).toHaveCSS('border-top-width', '1px');
  await expect(icon).toBeVisible();
});
