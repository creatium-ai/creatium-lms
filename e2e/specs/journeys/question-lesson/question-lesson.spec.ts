import { expect, test } from '../../../fixtures/learner';
import { expectNoA11yViolations } from '../../../helpers/a11y';
import { expectNoHorizontalOverflow } from '../../../helpers/layout';
import { pickTheme } from '../../../helpers/learner-theme';
import { noMockApi } from '../../../helpers/mock-api';
import { COURSES } from '../../../mock-api/courses-data';
import { itemId, MODULE_COURSES } from '../../../mock-api/module-courses';
import { DIVIDED as D } from '../../../mock-api/modules-data';
import { LearnerPage } from '../../../pages/learner-page';
import { ModulesPage } from '../../../pages/modules-page';

test.skip(noMockApi, 'signs in through the mock API');

const LESSON = `/courses/${MODULE_COURSES.questions}/items/${itemId('questions', 1)}`;
const ADD = 'Add questions';

test('an author adds a lesson with a question of the bank', async ({ page, signInAs }) => {
  const modules = new ModulesPage(page);
  const { courses } = modules;
  await signInAs('author');
  await modules.open(COURSES.divided);
  await courses.startItem(D.practice, 'Questions');
  await expect(courses.dialog).toHaveAccessibleName(ADD);
  await courses.dialogButton(ADD).click();
  await expect(courses.dialog.getByText('Choose at least one question.')).toBeVisible();

  await courses.dialogField('Title').fill('Check what you know');
  await courses.dialog.getByRole('searchbox').fill('fire door');
  await courses.dialog.getByRole('checkbox', { name: /fire door/ }).click();
  await expect(courses.dialog.getByText('1 question chosen')).toBeVisible();
  await expectNoA11yViolations(page);
  await courses.dialogButton(ADD).click();
  await expect(courses.dialog.getByRole('status').getByText(/Check what you know/)).toBeVisible();
});

for (const theme of ['atlas', 'paper', 'studio'] as const) {
  test(`a learner fails, tries again and passes, in ${theme}`, async ({
    page,
    signInAs,
    request,
  }) => {
    const learner = new LearnerPage(page);
    const { main } = learner;
    await pickTheme(request, await signInAs('it-admin'), theme);
    await signInAs('question-learner');
    await learner.open(LESSON);
    await expect(main.getByText('60% right is enough. You have 2 tries.')).toBeVisible();
    await learner.button('Start').click();

    await main.getByRole('radio', { name: 'Offer a discount' }).click();
    await expectNoHorizontalOverflow(page);
    await expectNoA11yViolations(page);
    await learner.button('Answer').click();
    await expect(main.getByText('Not right')).toBeVisible();
    await expect(main.getByText('You cannot answer a price before')).toBeVisible();
    await expectNoA11yViolations(page);
    await learner.button('Next question').click();
    await main.getByRole('checkbox', { name: 'Look at your phone' }).click();
    await learner.button('Answer').click();
    await learner.button('Next question').click();
    await main.getByRole('textbox', { name: 'Your answer' }).fill('cold call');
    await learner.button('Answer').click();
    await learner.button('See result').click();
    await expect(main.getByText('1 of 3 right, 33%.')).toBeVisible();

    await learner.button('Try again').click();
    await main.getByRole('radio', { name: 'Ask what they compare it with' }).click();
    await learner.button('Answer').click();
    await expect(learner.button('Next question')).toBeVisible();
    // A page that is opened again goes on with the question that is next.
    await learner.open(LESSON);
    await expect(main.getByText('Question 2 of 3')).toBeVisible();
    await main.getByRole('checkbox', { name: 'Repeat it in your own words' }).click();
    await main.getByRole('checkbox', { name: 'Let them finish' }).click();
    await learner.button('Answer').click();
    await learner.button('Next question').click();
    await main.getByRole('textbox', { name: 'Your answer' }).fill('Something else');
    await learner.button('Answer').click();
    await learner.button('See result').click();
    await expect(main.getByText('You passed')).toBeVisible();
    await expect(main.getByText('2 of 3 right, 66%.')).toBeVisible();
    await expect(learner.button('Try again')).toHaveCount(0);
  });
}
