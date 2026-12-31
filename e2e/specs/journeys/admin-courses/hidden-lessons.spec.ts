// An author hides a lesson and a module, and learners get neither until they are shown again.
import { expect, test } from '../../../fixtures/learner';
import { noMockApi } from '../../../helpers/mock-api';
import { expectSound } from '../../../helpers/sound';
import { COURSES } from '../../../mock-api/courses-data';
import { DIVIDED } from '../../../mock-api/modules-data';
import { LearnerModulesPage } from '../../../pages/learner-modules-page';
import { ModulesPage } from '../../../pages/modules-page';

const ID = COURSES.divided;

test.skip(noMockApi, 'signs in through the mock API');

test('an author hides a lesson, sees the course without it, and shows it again', async ({
  page,
  signInAs,
}) => {
  const modules = new ModulesPage(page);
  const learner = new LearnerModulesPage(page);
  const row = modules.item(DIVIDED.tour);
  const save = async () => {
    await modules.next.click();
    await expect(modules.courses.main.getByRole('link', { name: 'Edit content' })).toBeVisible();
  };
  const asLearner = async () => {
    await page.goto(`/courses/${ID}/preview`);
    const basics = learner.button(new RegExp(DIVIDED.basics));
    await basics.waitFor();
    // It starts closed on a phone, and a press before the page is ready does nothing.
    await expect(async () => {
      if ((await basics.getAttribute('aria-expanded')) === 'false') {
        await basics.click();
      }
      const welcome = learner.main.getByText(DIVIDED.welcome).filter({ visible: true });
      await expect(welcome.first()).toBeVisible({ timeout: 1_000 });
    }).toPass();
  };
  await signInAs('author');

  await test.step('the lesson stays in its place, with the word Hidden', async () => {
    await modules.open(ID);
    await modules.choose(modules.itemMenu(DIVIDED.tour), 'Hide');
    await expect(row.getByText('Hidden', { exact: true })).toBeVisible();
    await expect(modules.itemMenu(DIVIDED.tour)).toBeFocused();
    await expectSound(page);
    await save();
  });

  await test.step('learners do not see it', async () => {
    await asLearner();
    await expect(learner.main.getByText(DIVIDED.tour)).toHaveCount(0);
  });

  await test.step('shown again, it is back', async () => {
    await modules.open(ID);
    await modules.choose(modules.itemMenu(DIVIDED.tour), 'Show');
    await expect(row.getByText('Hidden', { exact: true })).toHaveCount(0);
    await save();
    await asLearner();
    await expect(
      learner.main.getByText(DIVIDED.tour).filter({ visible: true }).first(),
    ).toBeVisible();
  });
});
