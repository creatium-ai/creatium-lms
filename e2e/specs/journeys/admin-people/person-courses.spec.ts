import { expect, test } from '../../../fixtures/test';
import { expectNoA11yViolations } from '../../../helpers/a11y';
import { atEverySize } from '../../../helpers/every-size';
import { expectNoHorizontalOverflow } from '../../../helpers/layout';
import { noMockApi } from '../../../helpers/mock-api';
import { expectTouchTarget } from '../../../helpers/targets';
import { FIXTURES } from '../../../mock-api/people-data';
import { PeoplePage } from '../../../pages/people-page';

const NAME = 'Aiko Eze';

test.skip(noMockApi, 'signs in through the mock API');

test('a person opens from the list with their groups and how far their courses are', async ({
  page,
  signInAs,
}) => {
  const people = new PeoplePage(page);
  await signInAs('it-admin');
  await people.openList();
  await people.person(NAME).click();
  await expect(people.heading(NAME)).toBeVisible();

  await people.coursesTab('Done 5').click();
  await expect(people.courses.filter({ hasText: 'Data privacy' })).toContainText('Completed');
  await expect(people.main.getByRole('list', { name: 'Groups' })).toContainText('All staff');
  // A part whose answer cannot be read says so in its place, and the rest of the page is shown.
  await expect(people.main.getByText(/could not be loaded/)).toHaveCount(0);
  await expectNoA11yViolations(page);
  await expectNoHorizontalOverflow(page);
});

test('the page opens on how they are doing and what is left to do', async ({
  page,
  signInAs,
  isMobile,
}) => {
  test.slow();
  const people = new PeoplePage(page);
  await signInAs('it-admin');
  await people.openList();
  await people.person(NAME).click();

  await test.step('the numbers at the top are those of the two lists', async () => {
    await expect(people.number('Courses done')).toHaveText('5 of 6');
    await expect(people.number('In progress')).toHaveText('0');
    await expect(people.number('Last learned')).not.toBeEmpty();
    await expect(people.coursesTab('To do 1')).toHaveAttribute('aria-selected', 'true');
    await expect(people.courses).toHaveText(['Discovery calls, part 6Not started']);
  });

  await test.step('the arrow keys go to what is done', async () => {
    await people.coursesTab('To do 1').focus();
    await page.keyboard.press('ArrowRight');
    await expect(people.coursesTab('Done 5')).toBeFocused();
    await expect(people.courses).toHaveCount(5);
    await expect(people.courses.first()).toContainText('100%');
  });

  await test.step('both fit every size', async () => {
    if (isMobile) {
      await expectTouchTarget(people.coursesTab('To do 1'), 'to do');
    }
    await atEverySize(page, async () => {
      await expect(people.number('Courses done')).toBeVisible();
      await expect(people.coursesTab('Done 5')).toBeVisible();
    });
  });
});

test('the three numbers stand on one line on a small phone', async ({ page, signInAs }) => {
  const people = new PeoplePage(page);
  await page.setViewportSize({ width: 360, height: 800 });
  await signInAs('it-admin');
  await people.openPerson(FIXTURES.plain);
  const top = async (name: string) => (await people.number(name).boundingBox())?.y;
  // A day in the mock data: after thirty days the page shows the date itself.
  await expect(people.number('Last learned')).toHaveText(/days ago$|^\d{1,2} \w{3} \d{4}$/);
  expect(await top('Last learned')).toBe(await top('Courses done'));
});

test('courses in progress stand in the list to do, with how far they are', async ({
  page,
  signInAs,
}) => {
  const people = new PeoplePage(page);
  await signInAs('admin');
  await people.openPerson(FIXTURES.plain);
  await expect(people.number('Courses done')).toHaveText('0 of 2');
  await expect(people.number('In progress')).toHaveText('2');
  await expect(people.courses.filter({ hasText: 'Closing a sale' })).toContainText('34%');
  await people.coursesTab('Done 0').click();
  await expect(people.section('Courses').getByText('No course is done yet.')).toBeVisible();
  await expectNoA11yViolations(page);
});
