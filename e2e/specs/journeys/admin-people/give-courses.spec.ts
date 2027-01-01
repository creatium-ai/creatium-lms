import type { Locator, Page } from '@playwright/test';
import { expect, test } from '../../../fixtures/test';
import { controlCourses } from '../../../helpers/courses-api';
import { atEverySize } from '../../../helpers/every-size';
import { expectSound } from '../../../helpers/sound';
import { GiveCoursesDialog } from '../../../pages/give-courses-dialog';
import { GroupsPage } from '../../../pages/groups-page';
import { PeoplePage } from '../../../pages/people-page';

// Two published courses, and a group made by hand with people in it.
const [FIRST, SECOND] = ['A hard renewal call', 'Handling price objections'];
const DRAFT = 'Renewal call practice (not published yet, by itself only)';
const GROUP = 'Book club';

const ticks = (people: PeoplePage): Locator =>
  people.results.getByRole('checkbox', { name: /^Select (?!all)/, disabled: false });
const bar = (page: Page): Locator => page.getByRole('region', { name: 'Chosen people' });

async function openFor(page: Page, count: number): Promise<GiveCoursesDialog> {
  const people = new PeoplePage(page);
  for (let at = 0; at < count; at += 1) {
    await ticks(people).nth(at).check();
  }
  await bar(page).getByRole('button', { name: 'Give courses' }).click();
  return new GiveCoursesDialog(page);
}

test.describe('giving several courses at once', () => {
  test('an admin gives two people two courses, and sees who has them already', async ({
    page,
    signInAs,
  }) => {
    test.slow();
    await signInAs('it-admin');
    await new PeoplePage(page).openList();

    await test.step('the limits are said first, and a draft goes by itself only', async () => {
      const dialog = await openFor(page, 2);
      await expect(dialog.self).toContainText('Up to 20 published courses at once');
      await dialog.choose(FIRST, SECOND);
      await dialog.self.getByRole('searchbox').fill('Renewal call practice');
      await expect(dialog.self.getByRole('checkbox', { name: DRAFT })).toBeDisabled();
      await expect(dialog.self).toContainText('2 of 20 chosen');
      await atEverySize(page, () => expectSound(page));
    });

    await test.step('the count comes first, and saving gives exactly that', async () => {
      const dialog = new GiveCoursesDialog(page);
      await dialog.count();
      await expect(dialog.self).toContainText('2 people, 2 courses');
      await expect(dialog.self).toContainText(/\d new/);
      await atEverySize(page, () => expectSound(page));
      await dialog.give();
      await expect(dialog.self).toContainText(/courses? (was|were) given\./);
      await dialog.button('Done').click();
      await expect(bar(page)).toHaveCount(0);
    });

    await test.step('a second time there is nothing left to save', async () => {
      const dialog = await openFor(page, 2);
      await dialog.choose(FIRST, SECOND);
      await dialog.count();
      await expect(dialog.self).toContainText('Everyone has these courses already');
      await expect(dialog.button('Give courses')).toHaveCount(0);
    });
  });

  test('everyone in the filtered list can be chosen, from all its pages', async ({
    page,
    signInAs,
  }) => {
    const people = new PeoplePage(page);
    await signInAs('it-admin');
    await people.openList();
    await ticks(people).nth(0).check();
    await bar(page).getByRole('button', { name: 'Choose all' }).click();
    await expect(bar(page)).toContainText(/chosen, \d+ on other pages/);
    await expectSound(page);
  });

  test('after an unclear answer it counts again, and shows what was saved', async ({
    page,
    signInAs,
    request,
  }) => {
    const token = await signInAs('it-admin');
    await new PeoplePage(page).openList();
    const dialog = await openFor(page, 2);
    await dialog.choose(FIRST);
    await dialog.count();
    await controlCourses(request, token, { op: 'break_enrolment' });
    await dialog.give();
    await expect(dialog.self.getByRole('alert')).toContainText('may have been saved or not');
    await expect(dialog.button('Give courses')).toHaveCount(0);
    await dialog.button('Count again').click();
    await expect(dialog.self).toContainText('Everyone has this course already');
  });

  test('a refused save says that nothing was saved', async ({ page, signInAs, request }) => {
    const token = await signInAs('it-admin');
    await new PeoplePage(page).openList();
    const dialog = await openFor(page, 1);
    await dialog.choose(FIRST);
    await dialog.count();
    await controlCourses(request, token, { op: 'refuse_enrolment' });
    await dialog.give();
    await expect(dialog.self.getByRole('alert')).toContainText('nothing was saved');
    await dialog.button('Count again').click();
    await dialog.give();
    await expect(dialog.self).toContainText('1 course was given.');
  });

  test('everyone in a group can get several courses', async ({ page, signInAs }) => {
    const groups = new GroupsPage(page);
    await signInAs('it-admin');
    await groups.openList();
    await groups.link(GROUP).click();
    await groups.button('Give several courses').click();
    const dialog = new GiveCoursesDialog(page);
    await expect(dialog.self).toContainText('Who joins later does not');
    await dialog.choose(FIRST, SECOND);
    await dialog.count();
    await expect(dialog.self).toContainText('2 courses');
    await dialog.give();
    await expect(dialog.self).toContainText(/given\./);
  });
});
