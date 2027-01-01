// An author lets learners choose the next chapter, and the lesson is done at an ending.
import { bookDoc, type Chapter } from '@open-lms/contracts';
import { expect, test } from '../../../fixtures/learner';
import { expectNoHorizontalOverflow } from '../../../helpers/layout';
import { noMockApi } from '../../../helpers/mock-api';
import { expectSound } from '../../../helpers/sound';
import { expectTouchTarget } from '../../../helpers/targets';
import { COURSES } from '../../../mock-api/courses-data';
import { itemId, MODULE_COURSES } from '../../../mock-api/module-courses';
import { DIVIDED } from '../../../mock-api/modules-data';
import { ModulesPage } from '../../../pages/modules-page';

const chapter = (id: string, title: string, ...choices: [string, string][]): Chapter => ({
  id,
  title,
  level: 1,
  content: [],
  ...(choices.length > 0 && { choices: choices.map(([label, to]) => ({ label, to })) }),
});
const ROUTES = bookDoc([
  chapter('start', 'A customer calls', ['Listen first', 'listen'], ['Explain at once', 'explain']),
  chapter('listen', 'You listen', ['Offer help', 'end']),
  chapter('explain', 'You explain', ['Ask what is wrong', 'listen']),
  chapter('end', 'The call is over'),
]);

test('a learner takes two routes, and the lesson is done at the ending', async ({
  page,
  signInAs,
}) => {
  await signInAs('book-learner');
  await page.route('**/launch*', async (route) => {
    const response = await route.fetch();
    await route.fulfill({ response, json: { ...(await response.json()), page: ROUTES } });
  });
  const lesson = `/courses/${MODULE_COURSES.book}/items/${itemId('book', 1)}`;
  await page.goto(`${lesson}?chapter=gone`);
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const heading = (name: string) => page.getByRole('heading', { name, exact: true });
  await expect(heading('A customer calls')).toBeVisible();
  await expect(button('I have finished')).toHaveCount(0);
  await expectTouchTarget(button('Listen first'), 'A choice');
  await expectNoHorizontalOverflow(page);
  await expectSound(page);

  await button('Explain at once').click();
  await expect(heading('You explain')).toBeFocused();
  await button('Ask what is wrong').click();
  await button('Back').click();
  await expect(heading('You explain')).toBeFocused();
  await button('Start again').click();

  await button('Listen first').click();
  const done = page.waitForResponse(
    (response) => response.request().method() === 'POST' && /finish|complete/.test(response.url()),
  );
  await button('Offer help').click();
  await expect(heading('The call is over')).toBeFocused();
  expect((await done).ok()).toBe(true);
  await expect(button('I have finished')).toHaveCount(0);
});

test('an author adds choices and finds them again', async ({ page, signInAs }) => {
  test.skip(noMockApi, 'signs in through the mock API');
  await signInAs('author');
  const modules = new ModulesPage(page);
  const writer = page.getByRole('dialog', { name: 'Write a page' });
  const button = (name: string) => writer.getByRole('button', { name, exact: true });
  const title = writer.getByRole('textbox', { name: 'Chapter title' });
  const name = 'A hard call';
  await modules.open(COURSES.divided);
  await modules.courses.startItem(DIVIDED.basics, 'Page');
  await writer.getByRole('textbox', { name: 'Title', exact: true }).fill(name);
  await button('Make a book').click();
  await title.fill('A customer calls');
  await button('Add chapter').click();
  await expect(title).toBeFocused();
  await title.fill('You listen');
  await button('1 A customer calls').click();

  await button('Add a choice').click();
  const choice = writer.getByRole('group', { name: 'Choice 1' });
  await expect(choice.getByRole('combobox')).toContainText('You listen');
  await choice.getByRole('textbox', { name: 'Choice' }).fill('Listen first');
  await expectNoHorizontalOverflow(page);
  await expectSound(page);
  await button('2 You listen').click();
  await expect(writer.getByText('This is an ending. The lesson is done here.')).toBeVisible();
  await button('Done').click();
  await expect(modules.itemMenu(name)).toBeVisible();

  await page.reload();
  await modules.choose(modules.itemMenu(name), 'Change');
  await expect(choice.getByRole('textbox', { name: 'Choice' })).toHaveValue('Listen first');
});
