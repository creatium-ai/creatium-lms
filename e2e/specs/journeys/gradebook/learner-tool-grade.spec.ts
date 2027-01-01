import { expect, test } from '../../../fixtures/learner';
import { pickTheme } from '../../../helpers/learner-theme';
import { change } from '../../../helpers/learning';
import { MODULE_COURSES } from '../../../mock-api/module-courses';
import { LearnerPage } from '../../../pages/learner-page';

test('Room shows a shared course grade in front of the lesson player', async ({
  page,
  request,
  signInAs,
}) => {
  await pickTheme(request, await signInAs('admin'), 'studio');
  const token = await signInAs('linked-learner');
  const learner = new LearnerPage(page);
  const grades = page.getByRole('region', { name: 'Grades' });
  await learner.openCourse(MODULE_COURSES.wholeTool);
  await expect(learner.main.getByRole('heading', { name: 'Hard conversations' })).toBeVisible();
  await expect(grades).toHaveCount(0);

  await change(request, token, { action: 'share-tool-grade' });
  await learner.openCourse(MODULE_COURSES.wholeTool);
  await expect(grades).toContainText('Course grade: 85%');
  const score = grades.getByRole('listitem').getByText('85%', { exact: true });
  await score.scrollIntoViewIfNeeded();
  // A fixed lesson can cover the score even when Playwright considers it visible.
  await expect
    .poll(() =>
      score.evaluate((text) => {
        const { x, y, width, height } = text.getBoundingClientRect();
        return text.contains(document.elementFromPoint(x + width / 2, y + height / 2));
      }),
    )
    .toBe(true);
});
