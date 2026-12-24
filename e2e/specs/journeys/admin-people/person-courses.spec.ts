import { expect, test } from '../../../fixtures/test';
import { expectNoA11yViolations } from '../../../helpers/a11y';
import { expectNoHorizontalOverflow } from '../../../helpers/layout';
import { noMockApi } from '../../../helpers/mock-api';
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

  const courses = people.main.getByRole('list', { name: 'Courses' }).getByRole('listitem');
  await expect(courses.filter({ hasText: 'Data privacy' })).toContainText('Completed');
  await expect(people.main.getByRole('list', { name: 'Groups' })).toContainText('All staff');
  // A part whose answer cannot be read says so in its place, and the rest of the page is shown.
  await expect(people.main.getByText(/could not be loaded/)).toHaveCount(0);
  await expectNoA11yViolations(page);
  await expectNoHorizontalOverflow(page);
});
