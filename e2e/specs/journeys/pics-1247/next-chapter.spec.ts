import { bookDoc, type Chapter } from '@open-lms/contracts';
import { expect, test } from '../../../fixtures/learner';
import { pickTheme } from '../../../helpers/learner-theme';
import { noMockApi } from '../../../helpers/mock-api';
import { COURSES } from '../../../mock-api/courses-data';
import { itemId, MODULE_COURSES } from '../../../mock-api/module-courses';
import { DIVIDED } from '../../../mock-api/modules-data';
import { ModulesPage } from '../../../pages/modules-page';
import { LOOKS } from './looks';
import { takePicture } from './take-picture';

const LESSON = `/courses/${MODULE_COURSES.book}/items/${itemId('book', 1)}`;

const chapter = (
  id: string,
  title: string,
  text: string,
  ...choices: [string, string][]
): Chapter => ({
  id,
  title,
  level: 1,
  content: [{ type: 'paragraph', content: [{ type: 'text', text }] }],
  ...(choices.length > 0 && { choices: choices.map(([label, to]) => ({ label, to })) }),
});
const ROUTES = bookDoc([
  chapter(
    'start',
    'A customer calls',
    'The order is late, and the customer is upset. What do you do first?',
    ['Listen first', 'listen'],
    ['Explain at once', 'explain'],
  ),
  chapter('listen', 'You listen', 'The customer tells you what the delay means for the team.', [
    'Offer help',
    'end',
  ]),
  chapter('explain', 'You explain', 'The customer stops you: nobody has asked about the problem.', [
    'Ask what is wrong',
    'listen',
  ]),
  chapter('end', 'The call is over', 'You agreed on a new date, and the customer thanks you.'),
]);

test.skip(noMockApi, 'signs in through the mock API');

for (const { look, theme } of LOOKS) {
  test(`pictures of a learner who chooses what comes next in ${look}`, async ({
    page,
    signInAs,
    request,
  }) => {
    const main = page.getByRole('main');
    const button = (name: string) => main.getByRole('button', { name, exact: true });
    const heading = (name: string) => main.getByRole('heading', { name, exact: true });
    await pickTheme(request, await signInAs('it-admin'), theme);
    await signInAs('book-learner');
    await page.route('**/launch*', async (route) => {
      const response = await route.fetch();
      await route.fulfill({ response, json: { ...(await response.json()), page: ROUTES } });
    });
    await page.goto(LESSON);
    await expect(heading('A customer calls')).toBeVisible();
    await takePicture(page, `chapters-1-choose-${look}`, button('Listen first'));

    await button('Explain at once').click();
    await expect(heading('You explain')).toBeVisible();
    await takePicture(page, `chapters-2-other-way-${look}`, button('Ask what is wrong'));

    await button('Ask what is wrong').click();
    await button('Offer help').click();
    await expect(heading('The call is over')).toBeVisible();
    await takePicture(page, `chapters-3-the-end-${look}`, button('Start again'));
  });
}

test('pictures of an author who adds the choices', async ({ page, signInAs }) => {
  const modules = new ModulesPage(page);
  const writer = page.getByRole('dialog', { name: 'Write a page' });
  const button = (name: string) => writer.getByRole('button', { name, exact: true });
  const title = writer.getByRole('textbox', { name: 'Chapter title' });
  const words = writer.getByRole('textbox', { name: 'Page', exact: true });
  await signInAs('author');
  await modules.open(COURSES.divided);
  await modules.courses.startItem(DIVIDED.basics, 'Page');
  await writer.getByRole('textbox', { name: 'Title', exact: true }).fill('A hard call');
  await button('Make a book').click();
  await title.fill('A customer calls');
  await words.fill('The order is late, and the customer is upset. What do you do first?');
  for (const next of ['You listen', 'You explain']) {
    await button('Add chapter').click();
    await expect(title).toBeFocused();
    await title.fill(next);
  }
  await button('1 A customer calls').click();

  const choice = (place: number) => writer.getByRole('group', { name: `Choice ${place}` });
  for (const [at, label] of ['Listen first', 'Explain at once'].entries()) {
    await button('Add a choice').click();
    await choice(at + 1)
      .getByRole('textbox', { name: 'Choice' })
      .fill(label);
  }
  await expect(choice(1).getByRole('combobox')).toContainText('You listen');
  await expect(choice(2).getByRole('combobox')).toContainText('You explain');
  await takePicture(page, 'chapters-4-author-choices', choice(2));

  await button('3 You explain').click();
  const ending = writer.getByText('This is an ending. The lesson is done here.');
  await expect(ending).toBeVisible();
  await takePicture(page, 'chapters-5-author-ending', ending);
});
