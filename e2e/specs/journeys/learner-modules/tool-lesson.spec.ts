import type { BrowserContext } from '@playwright/test';
import { expect, test } from '../../../fixtures/learner';
import { expectNoA11yViolations } from '../../../helpers/a11y';
import { atEverySize } from '../../../helpers/every-size';
import { itemId, MODULE_COURSES } from '../../../mock-api/module-courses';
import { LearnerModulesPage } from '../../../pages/learner-modules-page';

const FIRST = 'First practice call';
const SECOND = 'Second practice call';
const LESSON = `/courses/${MODULE_COURSES.withTool}/items/${itemId('withTool', 2)}`;
const DONE_BY = 'This lesson is done when the tool sends your result.';
const WAITS = /^Waiting for your result from the tool/;
const NOT_YET = /^The tool has sent a result, but says that the lesson is not done yet/;

/** Opens the tool in its tab, has it send one result, and closes that tab again. */
async function sendResult(
  learner: LearnerModulesPage,
  context: BrowserContext,
  result: string,
): Promise<void> {
  const opened = context.waitForEvent('page');
  await learner.button(/opens in a new tab/).click();
  const tool = await opened;
  await expect(learner.main.getByText(WAITS)).toBeVisible();
  await tool.getByRole('button', { name: result }).click();
  await expect(tool.getByRole('heading', { name: 'Result sent' })).toBeVisible();
  await tool.close();
  await learner.comeBack();
}

test.describe('a lesson in an outside tool', () => {
  test('waits for the result of the tool, which finishes no other lesson', async ({
    page,
    context,
    signInAs,
  }) => {
    const learner = new LearnerModulesPage(page);
    await signInAs('linked-learner');
    await learner.open(LESSON);
    await expect(learner.heading(FIRST)).toBeVisible();
    await expect(learner.main.getByText(DONE_BY)).toBeVisible();

    await learner.button('Start the lesson').click();
    await sendResult(learner, context, 'Send a first result');
    await expect(learner.main.getByText(NOT_YET)).toBeVisible();
    await expect(learner.itemCompleted).toHaveCount(0);
    await expectNoA11yViolations(page);

    await learner.button('Open it again').click();
    await sendResult(learner, context, 'Finish the call');
    await expect(learner.itemCompleted).toBeVisible();
    await expect(learner.main.getByText(WAITS)).toHaveCount(0);
    await expect(learner.outline).toContainText('1 of 3 done');
    await learner.showItems();
    await expect(learner.inOutline(FIRST)).toContainText('Done');
    await expect(learner.inOutline(SECOND)).not.toContainText('Done');
  });

  test('says the same of a course that is a tool as a whole', async ({
    page,
    context,
    signInAs,
  }) => {
    const learner = new LearnerModulesPage(page);
    await signInAs('linked-learner');
    await learner.open(`/courses/${MODULE_COURSES.wholeTool}`);
    await expect(
      learner.main.getByText('This course is done when the tool sends your result.'),
    ).toBeVisible();
    await learner.button('Start the course').click();
    await sendResult(learner, context, 'Finish the call');
    await expect(learner.main.getByText('Course completed')).toBeVisible();
    await expect(learner.main.getByText(WAITS)).toHaveCount(0);
  });

  test('fits every screen', async ({ page, signInAs }) => {
    const learner = new LearnerModulesPage(page);
    await signInAs('linked-learner');
    await learner.open(LESSON);
    await atEverySize(page, async () => {
      await expect(learner.button('Start the lesson')).toBeVisible();
    });
  });
});
