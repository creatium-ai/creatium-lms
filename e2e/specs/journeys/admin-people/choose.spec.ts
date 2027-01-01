import type { Locator, Page } from '@playwright/test';
import { expect, test } from '../../../fixtures/test';
import { controlCourses } from '../../../helpers/courses-api';
import { expectSound } from '../../../helpers/sound';
import { expectTouchTarget } from '../../../helpers/targets';
import { GiveCoursesDialog } from '../../../pages/give-courses-dialog';
import { PeoplePage } from '../../../pages/people-page';

// A published course, and a group made by hand.
const COURSE = 'A hard renewal call';
const GROUP = 'Book club';

const ticks = (people: PeoplePage): Locator =>
  people.results.getByRole('checkbox', { name: /^Select (?!all)/, disabled: false });
const bar = (page: Page): Locator => page.getByRole('region', { name: 'Chosen people' });
const dialog = (page: Page): Locator => page.getByRole('dialog');

async function pickGroup(page: Page, option: string): Promise<void> {
  await dialog(page)
    .getByRole('button', { name: /^Group/ })
    .click();
  await page.getByRole('combobox', { name: /^Search/ }).fill(option);
  await page.getByRole('option', { name: new RegExp(`^${option}`) }).click();
}

async function giveCourse(page: Page): Promise<void> {
  await bar(page).getByRole('button', { name: 'Give courses' }).click();
  const give = new GiveCoursesDialog(page);
  await give.choose(COURSE);
  await give.count();
  await give.give();
  await expect(give.self).toContainText(/given\./);
  await give.button('Done').click();
}

/** One course with a date for the first two, the first of whom has it: each gets an answer. */
async function dateBoth(page: Page, people: PeoplePage): Promise<void> {
  await ticks(people).nth(0).check();
  await ticks(people).nth(1).check();
  await bar(page).getByRole('button', { name: 'Give courses' }).click();
  const give = new GiveCoursesDialog(page);
  await give.choose(COURSE);
  await give.dueOn('2099-08-01');
  await give.count();
  await expect(give.move).not.toBeChecked();
  await give.move.check();
  await expectSound(page);
  await give.give();
}

/** The first person in the list has the course, and the list is there again. */
async function giveTheFirst(page: Page, people: PeoplePage): Promise<void> {
  await people.openList();
  await ticks(people).nth(0).check();
  await giveCourse(page);
  await expect(bar(page)).toHaveCount(0);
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
  test('an IT admin keeps ticks across pages, gives them a course and adds them to a group', async ({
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
      for (const name of ['Give courses', 'Add to a group', 'Choose all', 'Clear']) {
        await expectTouchTarget(bar(page).getByRole('button', { name }), name);
      }
      await expectTouchTarget(people.rows.first().locator('[data-tick] label'), 'a tick');
    });

    await test.step('giving them a course ends the choice', async () => {
      await giveCourse(page);
      await expect(bar(page)).toHaveCount(0);
    });

    await test.step('the same people can go into a group made by hand', async () => {
      await ticks(people).nth(0).check();
      await bar(page).getByRole('button', { name: 'Add to a group' }).click();
      await pickGroup(page, GROUP);
      await dialog(page).getByRole('button', { name: 'Add to group' }).click();
      await expect(dialog(page)).toContainText(`1 added to ${GROUP}.`);
      await expectSound(page);
      await dialog(page).getByRole('button', { name: 'Done' }).click();
    });

    await test.step('another search drops the ticks', async () => {
      await ticks(people).nth(0).check();
      if (isMobile) {
        await people.search.fill('sato');
      } else {
        // From a tablet up the bar stands where the search is: the address asks instead.
        await people.openList('?q=sato');
      }
      await expect(page).toHaveURL(/q=sato/);
      await expect(bar(page)).toHaveCount(0);
    });
  });

  test('nothing moves when somebody is ticked, from a tablet up', async ({
    page,
    signInAs,
    isMobile,
  }) => {
    test.skip(isMobile, 'a phone has the bar at its foot');
    const people = new PeoplePage(page);
    await signInAs('it-admin');
    for (const width of [768, 1280]) {
      await page.setViewportSize({ width, height: 900 });
      await people.openList();
      const top = async (): Promise<number | undefined> =>
        (await people.rows.first().boundingBox())?.y;
      const before = await top();
      await ticks(people).nth(0).check();
      await expect(bar(page)).toBeVisible();
      await expect(people.search).toBeHidden();
      expect(await top(), `the first row at ${width}`).toBe(before);
      await expectSound(page);
      await bar(page).getByRole('button', { name: 'Clear' }).click();
      await expect(people.search).toBeVisible();
      await expect(people.results).toBeFocused();
    }
  });

  test('on a narrow phone the buttons share a line and the last row clears the bar', async ({
    page,
    signInAs,
    isMobile,
  }) => {
    test.skip(!isMobile, 'the bar at the foot is for phones');
    const people = new PeoplePage(page);
    await signInAs('it-admin');
    for (const width of [320, 360]) {
      await page.setViewportSize({ width, height: 700 });
      await people.openList();
      await ticks(people).nth(0).check();
      const giveBox = await bar(page).getByRole('button', { name: 'Give courses' }).boundingBox();
      const groupBox = await bar(page)
        .getByRole('button', { name: 'Add to a group' })
        .boundingBox();
      expect(giveBox?.y, `one line at ${width}`).toBe(groupBox?.y);
      expect(groupBox?.height, `words on one line at ${width}`).toBeLessThanOrEqual(48);
      await expectBarAtTheFoot(page, people);
      await expectSound(page);
    }
  });

  test('a choice ends with its search, also when that search is asked again', async ({
    page,
    signInAs,
    isMobile,
  }) => {
    test.skip(!isMobile, 'from a tablet up the bar stands where the search is');
    const people = new PeoplePage(page);
    await signInAs('it-admin');
    await people.openList();
    await ticks(people).nth(0).check();
    await expect(bar(page)).toContainText('1 chosen');
    await people.search.fill('sato');
    await expect(page).toHaveURL(/q=sato/);
    await expect(bar(page)).toHaveCount(0);
    await people.search.fill('');
    await expect(page).not.toHaveURL(/q=/);
    await expect(ticks(people).nth(1)).toBeVisible();
    await expect(people.results.getByRole('checkbox', { checked: true })).toHaveCount(0);
    await expect(bar(page)).toHaveCount(0);
  });

  test('a new date can go to who has the course already too', async ({ page, signInAs }) => {
    const people = new PeoplePage(page);
    await signInAs('it-admin');
    await giveTheFirst(page, people);
    await dateBoth(page, people);
    await expect(dialog(page)).toContainText(`2 enrolled or given this date in ${COURSE}.`);
    await dialog(page).getByRole('button', { name: 'Done' }).click();
    await expect(bar(page)).toHaveCount(0);
  });

  test('those who could not be enrolled are named, and can be tried again', async ({
    page,
    signInAs,
    request,
  }) => {
    const people = new PeoplePage(page);
    const token = await signInAs('it-admin');
    await giveTheFirst(page, people);
    await controlCourses(request, token, { op: 'refuse_enrolment' });
    await dateBoth(page, people);
    await expect(dialog(page)).toContainText(
      `1 enrolled or given this date in ${COURSE}, 1 could not be enrolled.`,
    );
    await expect(dialog(page).getByRole('listitem')).toHaveCount(1);
    await expectSound(page);
    await dialog(page).getByRole('button', { name: 'Try again' }).click();
    await expect(dialog(page)).toContainText(`2 enrolled or given this date in ${COURSE}.`);
    await page.keyboard.press('Escape');
    await expect(bar(page)).toHaveCount(0);
  });

  test('an enrollment without a clear answer is named, and is not sent again', async ({
    page,
    signInAs,
    request,
  }) => {
    const people = new PeoplePage(page);
    const token = await signInAs('it-admin');
    await giveTheFirst(page, people);
    await controlCourses(request, token, { op: 'break_enrolment' });
    await dateBoth(page, people);
    await expect(dialog(page)).toContainText(
      `1 enrolled or given this date in ${COURSE}, 1 enrollment not confirmed.`,
    );
    await expect(dialog(page).getByRole('listitem')).toContainText('may have been saved');
    await expect(dialog(page).getByRole('button', { name: 'Try again' })).toHaveCount(0);
    await expectSound(page);
  });

  test('an auditor gets no ticks', async ({ page, signInAs }) => {
    const people = new PeoplePage(page);
    await signInAs('auditor');
    await people.openList();
    await expect(people.people.first()).toBeVisible();
    await expect(people.results.getByRole('checkbox')).toHaveCount(0);
  });
});
