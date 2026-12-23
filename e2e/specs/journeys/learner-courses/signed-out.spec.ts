import { expect, test } from '../../../fixtures/learner';
import { expectNoA11yViolations } from '../../../helpers/a11y';
import { expectNoHorizontalOverflow } from '../../../helpers/layout';
import { expectTouchTarget } from '../../../helpers/targets';
import { fileURLToPath } from 'node:url';

test('a signed-out learner gets the sign-in page, at every size', async ({ page }) => {
  await page.goto('/courses');
  await expect(page).toHaveURL('/courses');
  const title = page.getByRole('heading', { level: 1, name: 'Welcome back!' });
  const next = page.getByRole('button', { name: /^(Continue|Send code)$/ });
  await expect(title).toBeVisible();
  await expect(page.getByRole('navigation')).toHaveCount(0);
  await expect(page.locator('form').first().locator('input[name="returnTo"]')).toHaveValue(
    '/courses',
  );
  await page.evaluate(() => document.fonts.ready);
  await expectNoA11yViolations(page);
  const email = page.getByRole('textbox', { name: 'Email' });
  await page.keyboard.press('Tab');
  await expect(email).toBeFocused();
  await email.fill('learner@example.org');
  await page.keyboard.press('Tab');
  await expect(next).toBeFocused();

  for (const [width, height] of [
    [320, 568],
    [536, 643],
    [844, 390],
    [768, 1024],
    [1366, 768],
    [1920, 1080],
  ] as const) {
    await page.setViewportSize({ width, height });
    await expectNoHorizontalOverflow(page);
    const field = await email.boundingBox();
    const label = page.locator('label span').filter({ hasText: /^Email$/ });
    await expect
      .poll(async () => {
        const box = await label.boundingBox();
        return field!.y - box!.y - box!.height;
      })
      .toBeGreaterThanOrEqual(6);
    const button = await next.boundingBox();
    expect(button!.y - field!.y - field!.height).toBeCloseTo(20, 0);
    const card = await page.getByRole('region', { name: 'Welcome back!' }).boundingBox();
    expect(card!.width).toBeLessThanOrEqual(440);
    const middle = card!.x + card!.width / 2;
    if (width >= 761) {
      expect(middle).toBeGreaterThan(width / 2);
    } else {
      expect(Math.abs(middle - width / 2)).toBeLessThan(12);
    }
    await next.scrollIntoViewIfNeeded();
    await expect(next).toBeInViewport({ ratio: 1 });
    await expectTouchTarget(next, 'Sign-in action');
  }
});

test('saved email keeps the Forge field and readable ink', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'Chromium exposes the autofill pseudo-state through CDP');
  await page.goto('/courses');
  const email = page.getByRole('textbox', { name: 'Email' });
  await email.fill('learner@example.org');
  await email.blur();
  const session = await page.context().newCDPSession(page);
  await session.send('DOM.enable');
  await session.send('CSS.enable');
  const { root } = await session.send('DOM.getDocument');
  const { nodeId } = await session.send('DOM.querySelector', {
    nodeId: root.nodeId,
    selector: 'input[type="email"]',
  });
  await session.send('CSS.forcePseudoState', { nodeId, forcedPseudoClasses: ['autofill'] });
  await expect(email).toHaveCSS('color-scheme', 'dark');
  await expect(email).toHaveCSS('-webkit-text-fill-color', 'rgb(255, 255, 255)');
  await expect(email).toHaveCSS('background-clip', 'text');
  await session.detach();
});

test('the learner challenge loads the public mark and preserves the realm fallback', async ({
  page,
}) => {
  const file = '../../../../deploy/keycloak/themes/open-lms/login/resources/learner/brand.js';
  const path = fileURLToPath(new URL(file, import.meta.url));
  await page.route('https://login.test/brand.js', (route) => route.fulfill({ path }));
  await page.route('https://site.test/light.svg', (route) =>
    route.fulfill({
      contentType: 'image/svg+xml',
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="5" height="5"/>',
    }),
  );
  await page.route('https://site.test/broken.svg', (route) =>
    route.fulfill({ contentType: 'image/svg+xml', body: 'not an image' }),
  );
  for (const logo of ['/light.svg', '//other.test/light.svg', '/broken.svg']) {
    await page.setContent(`<div id="kc-header-wrapper"><b>Academy <small>LMS</small></b></div>
      <script src="https://login.test/brand.js" data-logo="${logo}" data-web="https://site.test"></script>`);
    const header = page.locator('#kc-header-wrapper');
    if (logo === '/light.svg') {
      await expect(header.getByRole('img', { name: 'Academy' })).toHaveAttribute(
        'src',
        'https://site.test/light.svg',
      );
    } else {
      await expect(header).toHaveText('Academy LMS');
    }
    await expect(header.locator('small')).toHaveText('LMS');
  }
});
