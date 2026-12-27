import { expect, test } from '../../../fixtures/test';
import { controlCourses } from '../../../helpers/courses-api';
import { atEverySize } from '../../../helpers/every-size';
import { noMockApi } from '../../../helpers/mock-api';
import { expectSound } from '../../../helpers/sound';
import { COURSES } from '../../../mock-api/courses-data';
import { COURSES_PATH, CoursesPage } from '../../../pages/courses-page';

const SAID =
  'This LMS has a limit of 200 course categories. Deleted courses count until they are gone for good. Choose a category that is there.';

/** How far the ends of the "Add" button and of the box beside it are apart, in px. */
async function offBox(courses: CoursesPage): Promise<number> {
  const box = courses.main.locator('[data-field-frame]:has(#course-category)');
  const [field, button] = [await box.boundingBox(), await courses.button('Add').boundingBox()];
  return Math.round(Math.abs(button!.y + button!.height - (field!.y + field!.height)));
}

test.skip(noMockApi, 'signs in through the mock API');

test('one category too many is refused at its field, and one that is there is saved', async ({
  page,
  signInAs,
  request,
}) => {
  const courses = new CoursesPage(page);
  const token = await signInAs('admin');
  await controlCourses(request, token, { op: 'file' });
  await controlCourses(request, token, { op: 'fill_categories' });
  await courses.open(`${COURSES_PATH}/${COURSES.link}/edit`);
  await courses.button('+ New category').click();
  await courses.field('New category').fill('One too many');
  expect(await offBox(courses)).toBe(0);
  await courses.button('Save changes').click();
  await expect(courses.main.getByText(SAID)).toBeVisible();
  await expect(courses.field('New category')).toHaveValue('One too many');
  await expectSound(page);
  await atEverySize(page, async () => {
    await expect(courses.main.getByText(SAID)).toBeVisible();
    expect(await offBox(courses), 'the button stays beside the box').toBe(0);
  });

  await courses.field('New category').press('Escape');
  await courses.button('Safety and compliance').click();
  await courses.button('Save changes').click();
  await courses.openTab('Details');
  await expect(courses.details.getByText('Safety and compliance')).toBeVisible();
});
