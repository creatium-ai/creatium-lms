// An author writes between two lessons, and learners read it there. It is no lesson of its own.
import { expect, test } from '../../../fixtures/learner';
import { noMockApi } from '../../../helpers/mock-api';
import { expectSound } from '../../../helpers/sound';
import { COURSES } from '../../../mock-api/courses-data';
import { DIVIDED } from '../../../mock-api/modules-data';
import { LearnerModulesPage } from '../../../pages/learner-modules-page';
import { ModulesPage } from '../../../pages/modules-page';

const ID = COURSES.divided;
const TEXT = 'Take the tour before you meet your team.';

test.skip(noMockApi, 'signs in through the mock API');

test('an author writes above a lesson, sees it as a learner does, and takes it away', async ({
  page,
  signInAs,
}) => {
  const modules = new ModulesPage(page);
  const learner = new LearnerModulesPage(page);
  const menu = modules.itemMenu(DIVIDED.tour);
  const write = async (entry: string, text: string) => {
    await modules.open(ID);
    await modules.choose(menu, entry);
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('textbox', { name: 'Text' }).fill(text);
    await expectSound(page);
    await dialog.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(menu).toBeFocused();
  };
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
      const tour = learner.main.getByText(DIVIDED.tour).filter({ visible: true });
      await expect(tour.first()).toBeVisible({ timeout: 1_000 });
    }).toPass();
  };
  await signInAs('author');

  await test.step('it stands over the lesson in the editor', async () => {
    await write('Add text above', TEXT);
    await expect(modules.courses.main.getByText(TEXT)).toBeVisible();
    await expect(modules.moduleRow(1).locator('[data-item]')).not.toHaveCount(0);
    await save();
  });

  await test.step('learners read it between the lessons, and cannot press it', async () => {
    await asLearner();
    await expect(learner.main.getByText(TEXT)).toBeVisible();
    await expect(learner.main.getByRole('link', { name: TEXT })).toHaveCount(0);
    await expectSound(page);
  });

  await test.step('left empty, it is gone', async () => {
    await write('Change the text above', '');
    await expect(modules.courses.main.getByText(TEXT)).toHaveCount(0);
    await save();
    await asLearner();
    await expect(learner.main.getByText(TEXT)).toHaveCount(0);
  });
});
