import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const repo = new URL('../../../../', import.meta.url);
const theme = new URL('deploy/keycloak/themes/open-lms/login/resources/', repo);

async function render(page: Page, content: string) {
  await page.route('https://theme.test/**', async (route) => {
    const name = new URL(route.request().url()).pathname.slice(1);
    await route.fulfill({ path: fileURLToPath(new URL(name, theme)) });
  });
  await page.setContent(content);
  await page.addStyleTag({ url: 'https://theme.test/css/admin-motion.css' });
  await page.addStyleTag({ url: 'https://theme.test/css/email-code.css' });
  await page.addScriptTag({ url: 'https://theme.test/js/admin-motion.js' });
}

test('the separately shipped theme matches the web motion and all five photos', () => {
  const web = new URL('apps/web/', repo);
  const css = (url: URL) => readFileSync(url, 'utf8').replaceAll('\r\n', '\n');
  expect(css(new URL('css/admin-motion.css', theme))).toEqual(
    css(new URL('app/admin/_entry/admin-motion.module.css', web)),
  );
  for (const n of [1, 2, 3, 4, 5]) {
    const image = n === 1 ? 'admin-entry.webp' : `scene-${n}.webp`;
    expect(
      readFileSync(new URL('img/' + image, theme)).equals(
        readFileSync(new URL(`public/entry/admin/scene-${n}.webp`, web)),
      ),
    ).toBe(true);
  }
});

for (const id of ['lms-email-code', 'lms-code-form']) {
  test(`${id} plays a decorative 35s loop without controls or form changes`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await render(page, `<form id="${id}"><input value="123"></form>`);
    await expect(page.locator('figure img')).toHaveCount(5);
    await expect(page.getByRole('button')).toHaveCount(0);
    await page
      .locator('figure img')
      .evaluateAll((images) =>
        Promise.all(images.map((image) => (image as HTMLImageElement).decode())),
      );
    const shot = page.locator('figure').first();
    await expect(shot).toHaveCSS('animation-duration', '35s');
    await expect(shot.locator('img')).toHaveCSS('animation-play-state', 'running');
    expect(await shot.evaluate((el) => getComputedStyle(el, '::after').animationName)).toBe(
      'glimmer',
    );
    expect(await shot.evaluate((el) => getComputedStyle(el, '::after').animationPlayState)).toBe(
      'running',
    );
    await expect(shot).toHaveCSS('animation-play-state', 'running');
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await expect(shot).toHaveCount(0);
    await expect(page.locator('input')).toHaveValue('123');
  });
}

test('email actions do not add spacing on top of the 20px form gap', async ({ page }) => {
  await render(
    page,
    `<style>
    #lms-email-code { display: grid; }
    .pf-v5-u-pt-xs { padding-top: 4px !important; }
    .pf-v5-c-form__actions { margin: -8px; }
    .pf-v5-c-form__actions button { margin: 8px; }
  </style><form id="lms-email-code">
    <input type="email">
    <div class="pf-v5-c-form__actions pf-v5-u-pt-xs"><button id="lms-send-code">Send code</button></div>
  </form>`,
  );
  const field = await page.locator('input').boundingBox();
  const send = await page.locator('#lms-send-code').boundingBox();
  expect(send!.y - field!.y - field!.height).toBeCloseTo(20, 1);
});

test('learner, password, and reduced motion pages keep static backgrounds', async ({ page }) => {
  for (const content of [
    '<form id="kc-form"></form>',
    '<link href="/learner/learner.css"><form id="lms-code-form"></form>',
    '<form id="lms-code-form"></form>',
  ]) {
    await page.emulateMedia({
      reducedMotion: content.startsWith('<form id="lms') ? 'reduce' : 'no-preference',
    });
    await render(page, content);
    await expect(page.locator('figure, button')).toHaveCount(0);
  }
});
