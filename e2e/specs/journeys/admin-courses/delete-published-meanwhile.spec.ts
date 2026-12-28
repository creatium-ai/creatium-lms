import { expect, test } from '../../../fixtures/test';
import { expectClearOfTabs } from '../../../helpers/clear-of-tabs';
import { publishElsewhere } from '../../../helpers/courses-api';
import { noMockApi } from '../../../helpers/mock-api';
import { expectSound } from '../../../helpers/sound';
import { COURSES } from '../../../mock-api/courses-data';
import { CoursesPage } from '../../../pages/courses-page';

const DELETE = 'Delete course';

test.skip(noMockApi, 'signs in through the mock API');

test('a draft that someone else published is deleted only when that is agreed to again', async ({
  page,
  request,
  signInAs,
}) => {
  const courses = new CoursesPage(page);
  const token = await signInAs('admin');
  await courses.openCourse(COURSES.draft);
  await courses.openTab('Details');
  await publishElsewhere(request, token, COURSES.draft);
  await courses.chooseCourseAction(DELETE);
  await courses.confirm(DELETE).click();

  const reason = courses.messages.getByRole('alert').filter({ hasText: 'in the meantime' });
  await expect(reason).toContainText('so it was not deleted');
  await expect(courses.confirm(DELETE)).toHaveCount(0);
  await expect(reason).toBeVisible();
  await expect(courses.more).toBeFocused();
  await expectClearOfTabs(reason);
  await expectSound(page);
  await courses.openMore();
  await expect(courses.courseAction('Unpublish')).toBeVisible();

  await courses.chooseCourseAction(DELETE);
  await courses.confirm(DELETE).click();
  await expect(courses.main.getByText(/^The course was deleted\./)).toBeVisible();
  await expect(courses.course('Renewal call practice')).toHaveCount(0);
});
