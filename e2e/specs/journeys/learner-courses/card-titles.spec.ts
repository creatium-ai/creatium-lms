import type { Locator, Page } from '@playwright/test';
import { expect, test } from '../../../fixtures/test';
import { pickTheme } from '../../../helpers/learner-theme';
import { noMockApi } from '../../../helpers/mock-api';

test.skip(noMockApi, 'signs in through the mock API');

const LONG = /^Everything about Donau/;

const heights = (cards: Locator) =>
  cards.evaluateAll((all) => all.map((one) => Math.round(one.getBoundingClientRect().height)));

/** How many lines the title takes, and whether some of it is left out. */
const shape = (title: Locator) =>
  title.evaluate((one) => ({
    lines: Math.round(one.clientHeight / parseFloat(getComputedStyle(one).lineHeight)),
    cut: one.scrollHeight > one.clientHeight + 1,
  }));

/** Tabs to the control, since focus set by a script does not count as the keyboard's everywhere. */
async function tabTo(page: Page, control: Locator) {
  for (let presses = 0; presses < 60; presses += 1) {
    await page.keyboard.press('Tab');
    if (await control.evaluate((one) => one === document.activeElement)) {
      return;
    }
  }
  throw new Error('the keyboard never reached it');
}

// `elsewhere` is a part of the card away from the title, where the pointer opens nothing.
const PLACES = [
  {
    look: 'studio',
    path: '/',
    list: /^Your courses$/,
    title: 'h2',
    link: /^(Start|Continue|Open) /,
    elsewhere: 'a',
  },
  {
    look: 'paper',
    path: '/courses',
    list: /courses/i,
    title: 'b',
    link: LONG,
    elsewhere: '[data-cover]',
  },
] as const;

for (const { look, path, list, title, link, elsewhere } of PLACES) {
  test(`a long title leaves the ${look} cards one height, and is shown in full`, async ({
    page,
    request,
    signInAs,
  }, { project }) => {
    await pickTheme(request, await signInAs('it-admin'), look);
    await signInAs('modules-learner');
    await page.goto(path);
    const cards = page.getByRole('main').getByRole('list', { name: list }).first().locator('> li');
    const long = cards.filter({ hasText: LONG });
    const heading = long.locator(title);
    await expect(heading).toBeVisible();
    expect(new Set(await heights(cards)).size).toBe(1);
    expect(await shape(heading)).toEqual({ lines: 2, cut: true });

    const tip = page.getByRole('tooltip');
    const full = await heading.textContent();
    if (project.name === 'desktop') {
      await long
        .locator(elsewhere)
        .first()
        .hover({ position: { x: 8, y: 8 }, force: true });
      await page.waitForTimeout(700);
      await expect(tip).toHaveCount(0);
      await heading.hover();
      await expect(tip).toHaveText(full!);
      await page.mouse.move(0, 0);
      await expect(tip).toHaveCount(0);
      await tabTo(page, long.getByRole('link', { name: link }).first());
      await expect(tip).toHaveText(full!);
      await page.keyboard.press('Escape');
      await expect(tip).toHaveCount(0);
    } else {
      await heading.hover();
      await expect(tip).toHaveText(full!);
    }
  });
}

const outlineOf = (element: Locator) =>
  element.evaluate((one) => getComputedStyle(one).outlineStyle);

test('the keyboard on a Paper course outlines its card and nothing else', async ({
  page,
  request,
  signInAs,
}) => {
  await pickTheme(request, await signInAs('it-admin'), 'paper');
  await signInAs('modules-learner');
  await page.goto('/courses');
  const card = page.getByRole('main').getByRole('listitem').filter({ hasText: LONG });
  const link = card.getByRole('link', { name: LONG });
  await tabTo(page, link);
  expect({ card: await outlineOf(card), link: await outlineOf(link) }).toEqual({
    card: 'solid',
    link: 'none',
  });
});
