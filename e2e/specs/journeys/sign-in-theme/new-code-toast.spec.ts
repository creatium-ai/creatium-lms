import type { Locator, Page } from '@playwright/test';
import { expectNoA11yViolations } from '../../../helpers/a11y';
import { expect, test } from '../../../fixtures/test';
import { showKeycloakPage } from '../../../helpers/keycloak-page';

/** 640 x 360 and 960 x 540 are a laptop and a wide screen at 200% zoom. */
const SIZES = [
  { width: 320, height: 568 },
  { width: 360, height: 640 },
  { width: 640, height: 360 },
  { width: 768, height: 1024 },
  { width: 860, height: 480 },
  { width: 960, height: 540 },
  { width: 1280, height: 800 },
  { width: 1920, height: 1080 },
];
const TOLD = 'We sent a new code. The one before it no longer works.';
const VISIBLE_MS = 8000;

/** deploy/keycloak/email-code/resources/theme-resources/templates/sign-in-code.ftl, drawn. */
const TOAST = `<p id="lms-code-again" class="kc-feedback-text" role="status">
  <span class="fa fa-fw fa-check-circle" aria-hidden="true"></span>${TOLD}</p>`;
const ALERT = `<div class="pf-v5-c-alert pf-m-danger"><div class="pf-v5-c-alert__icon"></div>
  <span class="pf-v5-c-alert__title">You asked for several codes already.</span></div>`;
const codePage = (note: string): string => `${note}
  <p id="lms-code-sent">If <b>sam.lee@example.org</b> has an account here, a 6-digit code is on its way.</p>
  <form id="lms-code-form">
    <label for="code">Code</label>
    <span class="pf-v5-c-form-control"><input id="code" aria-describedby="lms-code-again"></span>
    <button class="pf-v5-c-button pf-m-primary">Sign in</button>
  </form>
  <form id="lms-code-more">
    <button class="pf-v5-c-button">Send a new code</button>
    <button class="pf-v5-c-button">Use your password</button>
  </form>
  <p id="lms-code-nothing">No email? Look in your spam folder. If you sign in through your school,
    your company or Google, go back and use that button.</p>`;

const toastOf = (page: Page): Locator => page.getByRole('status');

/** Holds the toast's animations at a moment, as if that much time had passed. */
const after = (page: Page, ms: number): Promise<void> =>
  page.locator('#lms-code-again').evaluate((toast, at) => {
    for (const animation of toast.getAnimations()) {
      animation.pause();
      animation.currentTime = at;
    }
  }, ms);

const covers = (page: Page): Promise<string[]> =>
  page.locator('#lms-code-again').evaluate((toast) => {
    const own = toast.getBoundingClientRect();
    const parts = document.querySelectorAll('h1, #kc-header-wrapper b, p[id], input, button');
    return [...parts]
      .filter((part) => part !== toast)
      .filter((part) => {
        const { left, right, top, bottom } = part.getBoundingClientRect();
        return left < own.right && right > own.left && top < own.bottom && bottom > own.top;
      })
      .map((part) => part.textContent);
  });

test.describe('the message about a new code', () => {
  for (const size of SIZES) {
    test(`moves nothing and covers nothing, ${size.width} x ${size.height}`, async ({ page }) => {
      await page.setViewportSize(size);
      const card = page.locator('.pf-v5-c-login__container');
      await showKeycloakPage(page, codePage(''));
      const without = await card.boundingBox();
      await showKeycloakPage(page, codePage(TOAST));
      await after(page, 1000);
      expect(await card.boundingBox()).toEqual(without);
      await expect(toastOf(page)).toBeInViewport({ ratio: 1 });
      expect(await covers(page)).toEqual([]);
      await page.evaluate(() => scrollTo(0, document.body.scrollHeight));
      expect(await covers(page), 'scrolled to the end').toEqual([]);
    });
  }

  test('goes away by itself, and not while the pointer is on it', async ({ page }) => {
    await showKeycloakPage(page, codePage(TOAST));
    await after(page, VISIBLE_MS - 100);
    await expect(toastOf(page)).toHaveCSS('opacity', '1');
    await toastOf(page).hover();
    await after(page, VISIBLE_MS * 2);
    await expect(toastOf(page)).toBeVisible();
    await page.mouse.move(0, 0);
    await after(page, VISIBLE_MS * 2);
    await expect(page.locator('#lms-code-again')).toBeHidden();
  });

  test('only fades for a person who asked for less motion', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await showKeycloakPage(page, codePage(TOAST));
    await after(page, 0);
    await expect(toastOf(page)).toHaveCSS('opacity', '0');
    await expect(toastOf(page)).toHaveCSS('transform', /^(none|matrix\(1, 0, 0, 1, 0, 0\))$/);
  });

  test('is read with the code field, also after it has gone', async ({ page }) => {
    await showKeycloakPage(page, codePage(TOAST));
    // The check waits until nothing moves, so the toast is kept there by a pointer.
    await toastOf(page).hover();
    await expectNoA11yViolations(page);
    await expect(toastOf(page)).toBeVisible();
    await page.mouse.move(0, 0);
    await after(page, VISIBLE_MS * 2);
    await expect(page.getByLabel('Code')).toHaveAccessibleDescription(TOLD);
  });

  test('an error stays in the card, with air under the title', async ({ page }) => {
    await showKeycloakPage(page, codePage(ALERT));
    const title = await page.getByRole('heading', { level: 1 }).boundingBox();
    const error = await page.locator('.pf-v5-c-alert').boundingBox();
    expect((error?.y ?? 0) - (title?.y ?? 0) - (title?.height ?? 0)).toBeGreaterThanOrEqual(12);
  });
});
