import { expect, test } from '../../../fixtures/learner';
import { itemId, MODULE_COURSES } from '../../../mock-api/module-courses';
import { LearnerModulesPage } from '../../../pages/learner-modules-page';

test('a learner answers a poll, sees the results and changes the answer', async ({
  page,
  signInAs,
}) => {
  await signInAs('poll-learner');
  const learner = new LearnerModulesPage(page);
  await learner.open('/courses/' + MODULE_COURSES.poll + '/items/' + itemId('poll', 1));
  const { main } = learner;

  // Who will know is said before anything is sent, and nothing of the others is there yet.
  await expect(main.getByText(/^Your answer is anonymous/)).toBeVisible();
  const shares = main.getByRole('definition');
  await expect(shares).toHaveCount(0);
  await learner.button('Send answer').click();
  await expect(main.getByText('Pick an answer first.')).toBeVisible();

  await main.getByRole('radio', { name: 'A checklist' }).click();
  await learner.button('Send answer').click();
  await expect(main.getByText('Thank you. Your answer is saved.')).toBeVisible();
  await expect(main.getByText(/^3 people answered/)).toBeVisible();
  await expect(shares).toHaveText(['67%', '33%', '0%']);
  await learner.showItems();
  await expect(learner.outline).toContainText('1 of 2 done');

  await learner.button('Change answer').click();
  await expect(main.getByRole('radio', { name: 'A checklist' })).toBeChecked();
  await main.getByRole('radio', { name: 'Time with a coach' }).click();
  await learner.button('Send answer').click();
  const mine = main.getByRole('term').filter({ hasText: 'Your answer' });
  await expect(mine).toContainText('Time with a coach');
  // One changed answer alone does not move the bars: that would tell what was picked.
  await expect(shares).toHaveText(['67%', '33%', '0%']);

  // It is still there for whoever comes back.
  await page.reload();
  await expect(main.getByText(/^3 people answered/)).toBeVisible();
  await learner.next.click();
  await expect(page).toHaveURL(new RegExp(itemId('poll', 2)));
});
