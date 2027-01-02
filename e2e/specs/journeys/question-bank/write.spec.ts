import { expect, test } from '../../../fixtures/test';
import { expectNoA11yViolations } from '../../../helpers/a11y';
import { atEverySize } from '../../../helpers/every-size';
import { noMockApi } from '../../../helpers/mock-api';
import { expectSound } from '../../../helpers/sound';

test.skip(noMockApi, 'signs in through the mock API');

const QUESTIONS = '/admin/courses/library/questions';

test('an author writes, copies, changes and archives a question', async ({ page, signInAs }) => {
  await signInAs('author');
  await page.goto('/admin/courses/library');
  await page.getByRole('link', { name: 'Question bank' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Question bank' })).toBeVisible();

  await page.getByRole('button', { name: 'New question' }).click();
  const form = page.getByRole('dialog', { name: 'New question' });
  await form.getByRole('textbox', { name: 'Question' }).fill('Who do you call first?');
  await form.getByRole('textbox', { name: 'Answer 1' }).fill('The site lead');
  await form.getByRole('textbox', { name: 'Answer 2' }).fill('The press');
  await form.getByRole('button', { name: 'Save' }).click();
  await expect(form.getByRole('alert')).toContainText('tick what is right');
  await form.getByRole('checkbox', { name: 'Answer 1 is right' }).click();
  await expectSound(page);
  await form.getByRole('button', { name: 'Save' }).click();
  await expect(form).toHaveCount(0);

  const rows = page.getByRole('region', { name: 'Questions' }).getByRole('listitem');
  await expect(rows).toHaveCount(3);
  const act = async (action: string, text = 'Who do you call first?') => {
    await page.getByRole('button', { name: `Actions for ${text}` }).click();
    await page.getByRole('menuitem', { name: action }).click();
  };
  await act('Copy');
  await form.getByRole('textbox', { name: 'Question' }).fill('Who do you call next?');
  await form.getByRole('button', { name: 'Save' }).click();
  await expect(rows).toHaveCount(4);

  await act('Edit', 'Who do you call next?');
  const changing = page.getByRole('dialog', { name: 'Edit question' });
  await changing.getByRole('textbox', { name: 'Question' }).fill('And after that?');
  await changing.getByRole('button', { name: 'Save' }).click();
  await expect(rows.first()).toContainText('And after that?');

  await act('Archive', 'And after that?');
  await expect(rows).toHaveCount(3);
  await page.getByRole('searchbox', { name: 'Search questions' }).fill('fire door');
  await expect(rows).toHaveCount(1);
  await expectNoA11yViolations(page);
});

test('the list and its form fit every size', async ({ page, signInAs, isMobile }) => {
  test.skip(isMobile, 'sets its own sizes');
  test.setTimeout(240_000);
  await signInAs('author');
  await page.goto(QUESTIONS);
  // The menu around the page has rows of its own.
  const rows = page.getByRole('region', { name: 'Questions' }).getByRole('listitem');
  await atEverySize(page, () => expect(rows.first()).toBeVisible());
  await page.getByRole('button', { name: 'New question' }).click();
  await atEverySize(page, () =>
    expect(page.getByRole('dialog', { name: 'New question' })).toBeVisible(),
  );
});
