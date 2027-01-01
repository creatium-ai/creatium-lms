import { expect, test } from '../../../fixtures/learner';
import { pickTheme } from '../../../helpers/learner-theme';
import { COURSES } from '../../../mock-api/courses-data';
import { itemId, MODULE_COURSES } from '../../../mock-api/module-courses';
import { DIVIDED as D } from '../../../mock-api/modules-data';
import { LearnerModulesPage } from '../../../pages/learner-modules-page';
import { ModulesPage } from '../../../pages/modules-page';

test('the author', async ({ page, signInAs }) => {
  const modules = new ModulesPage(page);
  const { dialog } = modules.courses;
  await signInAs('author');
  await modules.open(COURSES.divided);
  await expect(async () => {
    await modules.addItemTo(D.practice).press('Enter', { timeout: 500 });
    await expect(dialog).toBeVisible({ timeout: 500 });
  }).toPass();
  await modules.courses.tile('Poll').click();
  await dialog.getByLabel('Question').fill('What would help you most?');
  await dialog.getByLabel('Answer 1').fill('A checklist');
  await dialog.getByLabel('Answer 2').fill('Time with a coach');
  await page.waitForTimeout(500);
  await page.screenshot({ path: 'pics/1-add.png' });
});

for (const theme of ['atlas', 'paper', 'studio', 'gallery'] as const) {
  test(`a learner in ${theme}`, async ({ page, request, signInAs }) => {
    await pickTheme(request, await signInAs('it-admin'), theme as never);
    await signInAs('poll-learner');
    const learner = new LearnerModulesPage(page);
    await learner.open('/courses/' + MODULE_COURSES.poll + '/items/' + itemId('poll', 1));
    await expect(learner.main.getByText(/^Your answer is anonymous/)).toBeVisible();
    await page.waitForTimeout(500);
    await page.screenshot({ path: `pics/2-${theme}-ask.png` });
    await learner.main.getByRole('radio', { name: 'A checklist' }).click();
    await learner.button('Send answer').click();
    await expect(learner.main.getByText('Thank you. Your answer is saved.')).toBeVisible();
    await page.waitForTimeout(500);
    await page.screenshot({ path: `pics/3-${theme}-results.png` });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(500);
    await page.screenshot({ path: `pics/3-${theme}-phone.png` });
  });
}
