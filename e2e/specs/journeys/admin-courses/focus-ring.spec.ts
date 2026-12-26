import { expect, test } from '../../../fixtures/test';
import { noMockApi } from '../../../helpers/mock-api';
import { cutBy } from '../../../helpers/focus-ring';
import { COURSES } from '../../../mock-api/courses-data';
import { CoursesPage } from '../../../pages/courses-page';

test.skip(noMockApi, 'signs in through the mock API');

test('the focus ring of a radio row on the course form is whole on a phone', async ({
  page,
  signInAs,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signInAs('admin');
  const courses = new CoursesPage(page);
  await courses.open(`/admin/courses/${COURSES.link}/edit`);

  const rows = page.getByRole('radio', { checked: true });
  await expect(rows.first()).toBeVisible();
  for (const row of await rows.all()) {
    await row.focus();
    expect(await cutBy(row), 'sides of the ring the form cuts off').toEqual([]);
  }
});
