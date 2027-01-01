import { expect, test } from '../../../fixtures/learner';
import { expectNoA11yViolations } from '../../../helpers/a11y';
import { expectNoHorizontalOverflow } from '../../../helpers/layout';
import { COURSE_IDS } from '../../../mock-api/courses';
import { PackagePage } from '../../../pages/package-page';

test('a content package opens with its menu, and is done once it is open', async ({
  page,
  signInAs,
}) => {
  const learner = new PackagePage(page);
  await signInAs('package-learner');
  await learner.openCourse(COURSE_IDS.siteRules);
  await expect(learner.note('It counts as completed once you open it.')).toBeVisible();
  await learner.button('Start the course').click();

  const heading = (name: string) => learner.lesson.getByRole('heading', { name });
  await expect(heading('Bring your badge')).toBeVisible();
  await expect(learner.completed).toBeVisible();
  const menu = learner.main.getByRole('navigation', { name: 'Pages' });
  const first = menu.getByRole('button', { name: 'Before you come' });
  await expect(first).toHaveAttribute('aria-current', 'page');
  await expect(menu.getByRole('button', { name: 'On site' })).toHaveCount(0);
  await expectNoA11yViolations(page);
  await expectNoHorizontalOverflow(page);

  const second = menu.getByRole('button', { name: 'Where to park' });
  await second.click();
  await expect(heading('Park behind the hall')).toBeVisible();
  await expect(second).toHaveAttribute('aria-current', 'page');
  await expect(first).not.toHaveAttribute('aria-current');

  await learner.button('Close the course').click();
  await expect(learner.button('Open the course again')).toBeVisible();
});
