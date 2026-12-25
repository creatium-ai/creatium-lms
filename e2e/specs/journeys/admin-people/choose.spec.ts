import type { Locator, Page } from '@playwright/test';
import { expect, test } from '../../../fixtures/test';
import { expectSound } from '../../../helpers/sound';
import { expectTouchTarget } from '../../../helpers/targets';
import { PeoplePage } from '../../../pages/people-page';

// A course nobody is enrolled in yet, and a group made by hand.
const COURSE = 'Renewal call practice';
const GROUP = 'Book club';

const ticks = (people: PeoplePage): Locator =>
  people.results.getByRole('checkbox', { name: /^Select (?!all)/, disabled: false });
const bar = (page: Page): Locator => page.getByRole('region', { name: 'Chosen people' });
const dialog = (page: Page): Locator => page.getByRole('dialog');

async function pickIn(page: Page, field: 'Course' | 'Group', option: string): Promise<void> {
  await dialog(page)
    .getByRole('button', { name: new RegExp(`^${field}`) })
    .click();
  await page.getByRole('combobox', { name: /^Search/ }).fill(option);
  await page.getByRole('option', { name: new RegExp(`^${option}`) }).click();
}

async function enroll(page: Page): Promise<void> {
  await bar(page).getByRole('button', { name: 'Enroll in a course' }).click();
  await pickIn(page, 'Course', COURSE);
  await expectSound(page);
  await dialog(page).getByRole('button', { name: 'Enroll', exact: true }).click();
}

/** On a phone the bar stands at the foot: above the shell's tabs, and clear of the last row. */
async function expectBarAtTheFoot(page: Page, people: PeoplePage): Promise<void> {
  await page.mouse.wheel(0, 20000);
  const last = people.button('Next');
  await expect
    .poll(async () => {
      const row = await last.boundingBox();
      const chosen = await bar(page).boundingBox();
      const tabs = await page.locator('[data-phone-tabs]').boundingBox();
      return (
        row !== null &&
        chosen !== null &&
        tabs !== null &&
        row.y + row.height <= chosen.y &&
        chosen.y + chosen.height <= tabs.y
      );
    })
    .toBe(true);
}

test.describe('choosing several people', () => {
  test('an IT admin keeps ticks across pages, enrolls them and adds them to a group', async ({
    page,
    signInAs,
    isMobile,
  }) => {
    test.slow();
    const people = new PeoplePage(page);
    await signInAs('it-admin');
    await people.openList();

    await test.step('ticking shows a bar that counts, also from the next page', async () => {
      await expect(bar(page)).toHaveCount(0);
      await ticks(people).nth(0).check();
      await ticks(people).nth(1).check();
      await expect(bar(page)).toContainText('2 chosen');
      await people.pageButton('Next').click();
      await expect(page).toHaveURL(/after=/);
      await ticks(people).nth(0).check();
      await expect(bar(page)).toContainText('3 chosen, 2 on other pages');
      await expectSound(page);
    });

    await test.step('the bar covers nothing, and its controls fit a thumb', async () => {
      if (!isMobile) {
        return;
      }
      await expectBarAtTheFoot(page, people);
      for (const name of ['Enroll in a course', 'Add to a group', 'Clear']) {
        await expectTouchTarget(bar(page).getByRole('button', { name }), name);
      }
      await expectTouchTarget(people.rows.first().locator('[data-tick] label'), 'a tick');
    });

    await test.step('enrolling says how many, and a second time who was already in', async () => {
      await enroll(page);
      await expect(dialog(page)).toContainText('3 enrolled.');
      await expectSound(page);
      await dialog(page).getByRole('button', { name: 'Done' }).click();
      await expect(bar(page)).toHaveCount(0);
      await ticks(people).nth(0).check();
      await enroll(page);
      await expect(dialog(page)).toContainText('1 was already in.');
      await dialog(page).getByRole('button', { name: 'Done' }).click();
    });

    await test.step('the same people can go into a group made by hand', async () => {
      await ticks(people).nth(0).check();
      await bar(page).getByRole('button', { name: 'Add to a group' }).click();
      await pickIn(page, 'Group', GROUP);
      await dialog(page).getByRole('button', { name: 'Add to group' }).click();
      await expect(dialog(page)).toContainText('1 added.');
      await expectSound(page);
      await dialog(page).getByRole('button', { name: 'Done' }).click();
    });

    await test.step('another search drops the ticks', async () => {
      await ticks(people).nth(0).check();
      await people.search.fill('sato');
      await expect(page).toHaveURL(/q=sato/);
      await expect(bar(page)).toHaveCount(0);
    });
  });

  test('an auditor gets no ticks', async ({ page, signInAs }) => {
    const people = new PeoplePage(page);
    await signInAs('auditor');
    await people.openList();
    await expect(people.people.first()).toBeVisible();
    await expect(people.results.getByRole('checkbox')).toHaveCount(0);
  });
});
