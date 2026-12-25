import type { Locator, Page } from '@playwright/test';
import { expect, test } from '../../../fixtures/test';
import { expectNoA11yViolations } from '../../../helpers/a11y';
import { expectNoHorizontalOverflow } from '../../../helpers/layout';
import { expectTouchTarget } from '../../../helpers/targets';
import { FIXTURES } from '../../../mock-api/people-data';
import { PeoplePage } from '../../../pages/people-page';

const SIZES = [
  { name: 'the narrowest, or 400% zoom', width: 320, height: 640 },
  { name: 'phone portrait, small', width: 360, height: 800 },
  { name: 'phone portrait', width: 390, height: 844 },
  { name: 'phone landscape', width: 844, height: 390 },
  { name: 'tablet portrait', width: 768, height: 1024 },
  { name: 'tablet landscape', width: 1024, height: 768 },
  { name: 'small desktop', width: 1280, height: 720 },
  { name: 'desktop', width: 1440, height: 900 },
  { name: 'big desktop', width: 1920, height: 1080 },
];
// Narrower, the menu leaves too little room for a table.
const TABLE_FROM = 1024;
// A phone held upright.
const UPRIGHT = { width: 390, height: 844 };

/** Runs `check` at every size, on the page as it stands. */
async function atEverySize(page: Page, check: () => Promise<void>): Promise<void> {
  for (const { name, width, height } of SIZES) {
    await test.step(`${name}, ${width} x ${height}`, async () => {
      await page.setViewportSize({ width, height });
      await check();
      await expectNoHorizontalOverflow(page);
      await expectNoA11yViolations(page);
    });
  }
}

/** On screen without scrolling the page: what a dialog's buttons must always be. */
async function expectReachable(target: Locator, page: Page, touch: boolean): Promise<void> {
  await expect(target).toBeInViewport({ ratio: 1 });
  if (touch) {
    await expectTouchTarget(target, 'the button');
  }
}

/** What is left in an empty field after the words that say what it is for. */
const roomAfterWords = (search: Locator): Promise<number> =>
  search.evaluate(async (field: HTMLInputElement) => {
    await document.fonts.ready;
    const { font, letterSpacing, paddingLeft, paddingRight } = getComputedStyle(field);
    const pen = document.createElement('canvas').getContext('2d')!;
    Object.assign(pen, { font, letterSpacing });
    const words = pen.measureText(field.placeholder).width;
    return field.clientWidth - parseFloat(paddingLeft) - parseFloat(paddingRight) - words;
  });

test.describe('the people screens at every size', () => {
  test('the list: its main action, search and the menu for whom it shows', async ({
    page,
    signInAs,
    isMobile,
  }) => {
    test.slow();
    const people = new PeoplePage(page);
    await signInAs('it-admin');
    await people.openList();
    await atEverySize(page, async () => {
      await expectReachable(people.inviteButton, page, isMobile);
      await expect(people.search).toBeVisible();
      await expect(people.filter).toBeVisible();
      await expect(people.people.first()).toBeVisible();
    });
  });

  test('the search and the menu stay on one line, whatever is chosen', async ({
    page,
    signInAs,
  }) => {
    const people = new PeoplePage(page);
    await signInAs('it-admin');
    await people.openList('?role=manager&status=deactivated');
    await expect(people.filter).toHaveText('Managers, deactivated');
    for (const { width, height } of SIZES) {
      await test.step(`${width} wide`, async () => {
        await page.setViewportSize({ width, height });
        // The page can still move after a new size, between one measure and the next.
        await expect(async () => {
          const [menu, search] = [
            await people.filter.boundingBox(),
            await people.search.boundingBox(),
          ];
          const middleOf = (box: typeof menu) => box!.y + box!.height / 2;
          expect(Math.abs(middleOf(menu) - middleOf(search))).toBeLessThanOrEqual(2);
          expect(search?.width, 'the search keeps room for a name').toBeGreaterThan(90);
        }).toPass({ timeout: 5_000 });
        await expectNoHorizontalOverflow(page);
      });
    }
  });

  test('the search and the menu say their words whole on the narrowest phone', async ({
    page,
    signInAs,
  }) => {
    const people = new PeoplePage(page);
    await signInAs('it-admin');
    await page.setViewportSize({ width: 320, height: 640 });
    await people.openList();
    expect(await roomAfterWords(people.search)).toBeGreaterThanOrEqual(4);
    const words = people.filter.getByText('Everyone', { exact: true });
    expect(await words.evaluate((all) => all.scrollWidth - all.clientWidth)).toBeLessThanOrEqual(0);

    await people.openList('?role=manager&status=deactivated');
    expect(await roomAfterWords(people.search)).toBeGreaterThanOrEqual(4);
  });

  test('an ordinary email is read whole wherever there is a table', async ({ page, signInAs }) => {
    const people = new PeoplePage(page);
    await signInAs('it-admin');
    await people.openList('?q=aiko.eze');
    const email = people.main.getByText('aiko.eze@example.org').filter({ visible: true });
    for (const { name, width, height } of SIZES.filter((size) => size.width >= TABLE_FROM)) {
      await test.step(name, async () => {
        await page.setViewportSize({ width, height });
        await expect(email).toHaveCount(1);
        const hidden = await email.evaluate((line) => line.scrollWidth - line.clientWidth);
        expect(hidden).toBeLessThanOrEqual(0);
      });
    }
  });

  test('the longest name and email there can be', async ({ page, signInAs }) => {
    test.slow();
    const people = new PeoplePage(page);
    await signInAs('it-admin');
    await people.openList('?q=wolfe');
    await atEverySize(page, async () => expect(people.people).toHaveCount(1));
    await people.openPerson(FIXTURES.longName);
    await atEverySize(page, async () => expect(people.section('Status')).toBeVisible());
  });

  test('deactivating: the question and both answers stay on screen', async ({
    page,
    signInAs,
    isMobile,
  }) => {
    test.slow();
    const people = new PeoplePage(page);
    await signInAs('it-admin');
    await people.openPerson(FIXTURES.plain);
    await people.button('Deactivate').click();
    await atEverySize(page, async () => {
      await expectReachable(people.dialogButton('Cancel'), page, isMobile);
      await expectReachable(people.dialogButton('Deactivate'), page, isMobile);
    });
    await page.setViewportSize(UPRIGHT);
    await page.keyboard.press('Escape');
    await expect(people.dialog).toHaveCount(0);
  });
});
