import type { Page } from '@playwright/test';
import { expectNoA11yViolations } from '../../../helpers/a11y';
import { expect, test } from '../../../fixtures/test';
import { showKeycloakPage } from '../../../helpers/keycloak-page';

/** A password as Keycloak's field.ftl draws it, on the sign-in page and for a new one. */
const field = (invalid = ''): string => `<div>
  <label for="password">Password</label>
  <div class="pf-v5-c-input-group">
    <div class="pf-v5-c-input-group__item pf-m-fill"><span class="pf-v5-c-form-control">
      <input id="password" type="password" autocomplete="off" aria-invalid="${invalid}">
    </span></div>
    <div class="pf-v5-c-input-group__item">
      <button class="pf-v5-c-button pf-m-control" type="button" aria-label="Show password"></button>
    </div>
  </div></div>`;

const eye = (page: Page) => page.getByRole('button', { name: 'Show password' });

/** How the one box looks: the ring around it, and the borders of its two parts. */
const look = (page: Page) =>
  page.locator('.pf-v5-c-input-group').evaluate((box) => {
    const part = (selector: string) => getComputedStyle(box.querySelector(selector) ?? box);
    const input = part('.pf-v5-c-form-control');
    const button = part('button');
    return {
      ring: getComputedStyle(box).boxShadow,
      radius: getComputedStyle(box).borderRadius,
      ringOnInputOnly: input.boxShadow,
      left: input.borderTopColor,
      right: [button.borderTopColor, button.borderRightColor, button.borderBottomColor],
    };
  });

test.describe('a password and its eye', () => {
  test('are one box: one ring and one border while typing', async ({ page }) => {
    await showKeycloakPage(page, field());
    const calm = await look(page);
    expect(calm.ring).toBe('none');
    await page.getByRole('textbox', { name: 'Password' }).focus();
    const typing = await look(page);
    expect(typing.ring).toContain('3px');
    expect(typing.radius).toBe('12px');
    expect(typing.ringOnInputOnly).toBe('none');
    expect(typing.left).not.toBe(calm.left);
    expect(new Set([typing.left, ...typing.right]).size).toBe(1);
    await expectNoA11yViolations(page);
  });

  test('are both red when the password is wrong, also while typing', async ({ page }) => {
    await showKeycloakPage(page, field('true'));
    const error = await look(page);
    expect(error.left).toBe('rgb(164, 54, 31)');
    expect(new Set([error.left, ...error.right]).size).toBe(1);
    await page.getByRole('textbox', { name: 'Password' }).focus();
    const typing = await look(page);
    expect(new Set([error.left, typing.left, ...typing.right]).size).toBe(1);
    expect(typing.ring).toContain('3px');
  });

  test('the eye has a ring of its own, inside the box', async ({ page }) => {
    await showKeycloakPage(page, field());
    await page.getByRole('textbox', { name: 'Password' }).focus();
    await page.keyboard.press('Tab');
    await expect(eye(page)).toBeFocused();
    const ring = await eye(page).evaluate((it) => {
      const { outlineStyle, outlineWidth, outlineOffset } = getComputedStyle(it, '::after');
      return { outlineStyle, outlineWidth, inside: parseFloat(outlineOffset) <= -2 };
    });
    expect(ring).toEqual({ outlineStyle: 'solid', outlineWidth: '2px', inside: true });
    expect((await look(page)).ring).toBe('none');
  });
});
