import { expect, test } from '../../../fixtures/test';
import { expectNoHorizontalOverflow } from '../../../helpers/layout';
import { noMockApi } from '../../../helpers/mock-api';
import { COURSES } from '../../../mock-api/courses-data';
import { CoursesPage } from '../../../pages/courses-page';

/** What a window over the whole screen keeps free at its sides, as the other windows do. */
const MARGIN = 24;

test.skip(noMockApi, 'signs in through the mock API');

test('the window to enroll people keeps its margin on a phone on its side', async ({
  page,
  signInAs,
}) => {
  const courses = new CoursesPage(page);
  await signInAs('admin');
  await courses.openCourse(COURSES.link);
  await courses.button('Enroll people').click();
  const people = page.getByRole('dialog', { name: /^Enroll people in/ });
  const parts = {
    title: people.getByRole('heading', { name: /^Enroll people in/ }),
    list: people.getByRole('list', { name: 'People to choose from' }),
    search: people.getByRole('searchbox'),
  };
  for (const size of [
    { width: 844, height: 390 },
    { width: 667, height: 375 },
  ]) {
    await page.setViewportSize(size);
    for (const [name, part] of Object.entries(parts)) {
      const at = `${name} at ${size.width}`;
      const edges = async () => {
        const box = await part.boundingBox();
        return box ? Math.min(box.x, size.width - box.x - box.width) : -1;
      };
      await expect.poll(edges, at).toBeGreaterThanOrEqual(MARGIN);
    }
    await expectNoHorizontalOverflow(page);
  }
});
