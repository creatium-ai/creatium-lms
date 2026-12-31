import { expect, test } from '../../../fixtures/learner';
import { expectNoHorizontalOverflow } from '../../../helpers/layout';
import { COURSES } from '../../../mock-api/courses-data';
import { LearnerPage } from '../../../pages/learner-page';

test('an admin lists a course and a learner enrolls from the catalog', async ({
  page,
  signInAs,
}) => {
  const learner = new LearnerPage(page);
  const title = 'Handling price objections';
  const menu = page.getByRole('navigation', { name: 'Main' });
  const catalog = menu.getByRole('link', { name: 'Catalog' });
  await signInAs('new-learner');
  await learner.open();
  await expect(menu).toBeVisible();
  await expect(catalog).toHaveCount(0);

  await signInAs('admin');
  await page.goto(`/admin/courses/${COURSES.link}`);
  await page.getByRole('tab', { name: 'Details' }).click();
  const toggle = page.getByRole('switch', { name: 'Show in the catalog' });
  await expect(toggle).not.toBeChecked();
  await toggle.click();
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByText('Catalog setting saved.')).toBeVisible();

  await signInAs('new-learner');
  await learner.open();
  await catalog.click();
  await expect(page).toHaveURL('/learner/catalog');
  await expect(learner.heading('Course catalog')).toBeVisible();
  await expectNoHorizontalOverflow(page);
  await learner.button(`Enroll in ${title}`).click();
  const open = learner.link('Open course');
  await expect(open).toBeFocused();
  await open.click();
  await expect(learner.heading(title)).toBeVisible();
  await learner.open();
  await expect(learner.row(title)).toHaveCount(1);
  await catalog.click();
  await expect(learner.main).toContainText('No new courses are available.');
});
