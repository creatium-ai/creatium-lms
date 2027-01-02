import { expect, test } from '@playwright/test';
import { expectNoA11yViolations } from '../../../helpers/a11y';

/** Words on a sheet of glass that is a `::before`, over a ground that goes from dark to light. */
const glass = (words: string, sheet = 'rgb(12 12 13 / 62%)') => `<!doctype html><html lang="en">
  <title>Glass</title>
  <meta name="viewport" content="width=device-width">
  <style>
    body { margin: 0; font: 16px sans-serif; color: #fff; background: #1a1817 }
    main::before { position: fixed; inset: 0; z-index: -1; content: '';
      background: linear-gradient(90deg, #333, #ccc) }
    .pane { position: relative; isolation: isolate; padding: 16px }
    .pane::before { position: absolute; inset: 0; z-index: -1; content: '';
      background: ${sheet}; backdrop-filter: blur(20px) }
  </style>
  <main><h1>Glass</h1><div class="pane">${words}</div></main></html>`;

const FAR = '<div style="height: 3000px"></div>';
const INITIALS = 'display: inline-block; padding: 8px; background: #edf3f2';

test('words on glass that can be read are fine, and the page stays where it was', async ({
  page,
}) => {
  await page.setContent(glass(`<p>Short words</p>${FAR}<p>At the end</p>`));
  await page.evaluate(() => window.scrollTo(0, 400));
  await expectNoA11yViolations(page);
  expect(await page.evaluate(() => window.scrollY)).toBe(400);
});

for (const [name, words, sheet] of [
  ['have a color of their own', '<p style="color: #555">Weak</p>'],
  ['let too much through', '<p style="opacity: 0.4">Weak</p>'],
  ['are far down', `${FAR}<p style="color: #555">Weak</p>`],
  ['stand in a pale circle', `<span aria-hidden="true" style="${INITIALS}">Weak</span>`],
  ['end over the light part', '<p style="text-align: right">Weak</p>', 'rgb(12 12 13 / 20%)'],
] as const) {
  test(`words on glass that ${name} are found when they are weak`, async ({ page }) => {
    await page.setContent(glass(words, sheet));
    const answer = await expectNoA11yViolations(page).catch(String);
    expect(answer).toMatch(/color-contrast: .{1,2}Weak.{1,2} has/);
  });
}

const lines = (count: number) =>
  Array.from({ length: count }, (_, at) => `<p>Line ${at}</p>`).join('');

test('a line half under a bar is measured where it stands free', async ({ page }) => {
  const bar = 'position: fixed; inset: auto 0 0; height: 78px; background: #e9eef2; color: #111';
  await page.setContent(glass(`${lines(30)}<nav style="${bar}">Bar</nav>`));
  for (const scroll of [0, 12, 24]) {
    await page.evaluate((top) => window.scrollTo(0, top), scroll);
    await expectNoA11yViolations(page);
  }
});

test('many lines need few pictures, and a page that has not changed none', async ({ page }) => {
  let pictures = 0;
  const take = page.screenshot.bind(page);
  page.screenshot = (options) => {
    pictures += 1;
    return take(options);
  };
  const cover = '<div role="dialog" aria-label="On top" class="cover">Over it</div>';
  const style =
    '<style>.cover { position: fixed; inset: 0; background: #fff; color: #111 }</style>';
  await page.setContent(glass(`${lines(120)}${style}${cover}`));
  await expectNoA11yViolations(page);
  expect(pictures).toBe(1);
  await expectNoA11yViolations(page);
  expect(pictures).toBe(1);
});

test('words under a dialog are left out, and the report says so', async ({ page }) => {
  const cover = '<div style="position: fixed; inset: 0; background: #fff"></div>';
  await page.setContent(glass(`<p>Behind</p>${cover}`));
  await expectNoA11yViolations(page);
  const notes = test.info().annotations.filter(({ type }) => type === 'contrast not measured');
  expect(notes.length).toBeGreaterThan(0);
});
