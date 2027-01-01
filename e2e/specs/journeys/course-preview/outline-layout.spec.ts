// An author chooses how learners see the lessons of a course, and looks at it as they will.
import { expect, test } from '../../../fixtures/learner';
import { expectNoA11yViolations } from '../../../helpers/a11y';
import { expectNoHorizontalOverflow } from '../../../helpers/layout';
import { noMockApi } from '../../../helpers/mock-api';
import { COURSES } from '../../../mock-api/courses-data';
import { DIVIDED } from '../../../mock-api/modules-data';
import { CoursesPage } from '../../../pages/courses-page';
import { LearnerModulesPage } from '../../../pages/learner-modules-page';

const ID = COURSES.divided;

test.skip(noMockApi, 'signs in through the mock API');

test('one module at a time is saved, and is what the preview shows', async ({ page, signInAs }) => {
  const courses = new CoursesPage(page);
  const learner = new LearnerModulesPage(page);
  await signInAs('author');

  await test.step('it is chosen in the details of the course', async () => {
    await page.goto(`/admin/courses/${ID}/edit`);
    const choice = courses.main.getByRole('radio', { name: 'One module at a time' });
    await expect(courses.main.getByRole('radio', { name: 'List of modules' })).toBeChecked();
    await choice.check();
    await courses.main.getByRole('button', { name: 'Save changes' }).click();
    await expect(page).toHaveURL(new RegExp(`/admin/courses/${ID}$`));
  });

  await test.step('the first module is open, with the way to the next', async () => {
    await page.goto(`/courses/${ID}/preview`);
    await expect(learner.link(new RegExp(DIVIDED.welcome)).first()).toBeVisible();
    await expect(learner.main.getByText(/^Module 1 of \d+$/)).toBeVisible();
    await expectNoA11yViolations(page);
    await expectNoHorizontalOverflow(page);
    await learner.button(/^Next module/).click();
    await expect(learner.main.getByText(/^Module 2 of \d+$/)).toBeVisible();
  });
});
