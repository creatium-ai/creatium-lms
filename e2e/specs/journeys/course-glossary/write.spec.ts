import { expect, test } from '../../../fixtures/test';
import { explain } from '../../../helpers/glossary-api';
import { noMockApi } from '../../../helpers/mock-api';
import { expectSound } from '../../../helpers/sound';
import { COURSES } from '../../../mock-api/courses-data';
import { CoursesPage } from '../../../pages/courses-page';

test.skip(noMockApi, 'signs in through the mock API');

const SUGGESTED = {
  id: 'a47a47a4-0000-4000-8000-000000000001',
  term: 'Markup',
  meaning: 'What is added to the cost.',
};

test('an author explains a term, lets people suggest, and decides on a suggestion', async ({
  page,
  signInAs,
  request,
}) => {
  const courses = new CoursesPage(page);
  const token = await signInAs('author');
  await explain(request, token, { courseId: COURSES.link, waiting: [SUGGESTED] });
  await courses.openCourse(COURSES.link);
  await courses.openTab('Details');
  const card = courses.main.getByRole('group', { name: 'Glossary' });
  const terms = card.getByRole('list', { name: 'Terms' }).getByRole('heading');

  const choice = card.getByRole('switch', { name: 'People can suggest terms' });
  await expect(choice).not.toBeChecked();
  await choice.click();
  await expect(choice).toBeChecked();

  await card.getByRole('button', { name: 'New term' }).click();
  const writing = page.getByRole('dialog', { name: 'New term' });
  await writing.getByRole('textbox', { name: 'Term' }).fill('Gross margin');
  await writing.getByRole('textbox', { name: 'What it means' }).fill('Sales less their cost.');
  await expectSound(page);
  await writing.getByRole('button', { name: 'Save' }).click();
  await expect(writing).toHaveCount(0);
  await expect(terms).toHaveText(['Gross margin']);

  await card.getByRole('button', { name: 'Review Markup' }).click();
  const deciding = page.getByRole('dialog', { name: 'Suggested term' });
  await expect(deciding.getByRole('button', { name: 'Decline' })).toBeVisible();
  await deciding.getByRole('textbox', { name: 'What it means' }).fill('Added to the cost.');
  await deciding.getByRole('button', { name: 'Accept' }).click();
  await expect(deciding).toHaveCount(0);
  await expect(terms).toHaveText(['Gross margin', 'Markup']);
  await expect(card.getByText('Added to the cost.')).toBeVisible();
  await expect(card.getByRole('list', { name: 'Suggestions' })).toHaveCount(0);

  await card.getByRole('button', { name: 'Delete Gross margin' }).click();
  const asked = page.getByRole('alertdialog', { name: 'Delete this term?' });
  await asked.getByRole('button', { name: 'Delete' }).click();
  await expect(terms).toHaveText(['Markup']);
});
