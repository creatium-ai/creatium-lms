import { expect, test } from '../../../fixtures/learner';
import { expectNoA11yViolations } from '../../../helpers/a11y';
import { atEverySize } from '../../../helpers/every-size';
import { expectTouchTarget } from '../../../helpers/targets';
import { itemId, MODULE_COURSES } from '../../../mock-api/module-courses';
import { LearnerModulesPage } from '../../../pages/learner-modules-page';

const lesson = (place: number) =>
  `/courses/${MODULE_COURSES.onboarding}/items/${itemId('onboarding', place)}`;
const OFFLINE = [/ERR_INTERNET_DISCONNECTED/, /request failed: /];

test('the next lesson offline: the learner stays, and goes on once the connection is back', async ({
  context,
  pageExpecting,
  signInAs,
  isMobile,
}) => {
  const page = await pageExpecting(OFFLINE);
  const learner = new LearnerModulesPage(page);
  const question = page.getByRole('alertdialog', { name: 'There is no connection' });
  const again = question.getByRole('button', { name: 'Try again' });
  await signInAs('modules-learner');
  await learner.open(lesson(1));
  await expect(learner.next).toBeVisible();

  await test.step('it says why the page did not open, over the lesson', async () => {
    await context.setOffline(true);
    await learner.next.click();
    await expect(question).toContainText('Check your connection, then try again.');
    await expect(again).toBeFocused();
    if (isMobile) {
      await expectTouchTarget(again, 'try again');
    }
    await expectNoA11yViolations(page);
    await atEverySize(page, () => expect(again).toBeInViewport());
    await expect(page).toHaveURL(new RegExp(`${lesson(1)}$`));
  });

  await test.step('it can be closed, and the lesson is still there', async () => {
    await question.getByRole('button', { name: 'Stay here' }).click();
    await expect(question).toHaveCount(0);
    await expect(learner.heading('Welcome')).toBeVisible();
  });

  await test.step('another try says that there is still no connection', async () => {
    await learner.next.click();
    await again.click();
    await expect(question).toContainText('There is still no connection.');
  });

  await test.step('once it is back, the same button opens the lesson', async () => {
    await context.setOffline(false);
    await again.click();
    await expect(page).toHaveURL(new RegExp(`${lesson(2)}$`));
    await expect(learner.heading('Why price objections happen')).toBeVisible();
    await expect(question).toHaveCount(0);
    await expect(learner.main).toBeFocused();
  });
});
