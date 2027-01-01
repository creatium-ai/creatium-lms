import { expect, test } from '../../../fixtures/learner';
import { expectNoHorizontalOverflow } from '../../../helpers/layout';
import { SKILL_IDS } from '../../../mock-api/profiles';
import { scoredPerson } from '../../../mock-api/skill-plans';
import { LearnerPage } from '../../../pages/learner-page';

test('a reviewer starts a plan, writes a review and ends it', async ({ page, signInAs }) => {
  await signInAs('admin');
  await page.goto(`/admin/people/${scoredPerson()}`);
  await page.getByRole('combobox', { name: 'New plan' }).click();
  await page.getByRole('option', { name: 'Negotiation' }).click();
  const dialog = page.getByRole('dialog', { name: 'Negotiation' });
  await dialog.getByRole('combobox', { name: 'Target level' }).click();
  await page.getByRole('option', { name: 'Level 4' }).click();
  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(dialog.getByText(/Waiting for the learner to agree/)).toBeVisible();

  await dialog.getByRole('button', { name: 'Add a note' }).click();
  await dialog.getByRole('textbox', { name: 'Note' }).fill('Good start with the new team');
  await dialog.getByRole('button', { name: 'Save' }).click();
  const history = dialog.getByRole('list', { name: 'History' });
  await expect(history.getByRole('listitem')).toHaveCount(2);
  await dialog.getByRole('button', { name: 'End plan' }).click();
  await expect(history.getByRole('listitem')).toHaveCount(3);
  await dialog.getByRole('button', { name: 'Close' }).last().click();

  const plans = page.getByRole('list', { name: 'Skill plans' });
  await expect(plans).toContainText('Ended');
  await expectNoHorizontalOverflow(page);
  await page.reload();
  await plans.getByRole('button', { name: 'Open the plan for Negotiation' }).click();
  await expect(history).toContainText('Good start with the new team');
});

test('a learner agrees to a target, and the level stays as it was', async ({ page, signInAs }) => {
  const learner = new LearnerPage(page);
  await signInAs('learner');
  await learner.open(`/skills/${SKILL_IDS.negotiation}`);
  await learner.main.getByRole('button', { name: 'Your plan' }).click();
  const dialog = page.getByRole('dialog', { name: 'Negotiation' });
  await expect(dialog).toContainText('Ready for larger deals');
  await dialog.getByRole('button', { name: 'Agree to level 4' }).click();
  await expect(dialog.getByText('Target level 4, level 2 now • Agreed')).toBeVisible();
  await dialog.getByRole('button', { name: 'Close' }).last().click();
  await expect(learner.main).toContainText('Level 2 of 5');
  await expectNoHorizontalOverflow(page);
  await page.reload();
  await learner.main.getByRole('button', { name: 'Your plan' }).click();
  await expect(dialog.getByText(/Agreed$/)).toBeVisible();
});
