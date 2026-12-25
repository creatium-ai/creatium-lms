import { expect, test } from '../../../fixtures/test';
import { atEverySize } from '../../../helpers/every-size';
import { noMockApi } from '../../../helpers/mock-api';
import { COURSES } from '../../../mock-api/courses-data';
import { CoursesPage } from '../../../pages/courses-page';

test.skip(noMockApi, 'signs in through the mock API');

const TIME = 'Time spent';

test('time spent is told of a video, and left out for a link, which measures none', async ({
  page,
  signInAs,
}) => {
  test.slow();
  const courses = new CoursesPage(page);
  await signInAs('admin');
  await courses.openCourse(COURSES.link);
  await courses.openTab('People');
  await atEverySize(page, async () => {
    await expect(courses.learners).toContainText('Started');
    await expect(courses.learners).not.toContainText(TIME);
  });

  await courses.openCourse(COURSES.watched);
  await courses.openTab('People');
  await atEverySize(page, async () => {
    await expect(courses.learners).toContainText('34% done');
    await expect(courses.learners).toContainText(TIME);
  });
});
