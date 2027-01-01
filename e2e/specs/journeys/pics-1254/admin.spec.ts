import { expect, test } from '../../../fixtures/test';
import { noMockApi } from '../../../helpers/mock-api';
import { report, write } from './messages-api';
import { takePicture } from './take-picture';

const PLACE = '/admin/settings/messages';
const BAD = 'Do your own work!';

test.skip(noMockApi, 'signs in through the mock API');

test('pictures of Settings > Messages', async ({ page, request, signInAs }) => {
  const main = page.getByRole('main');
  const author = await signInAs('author');
  const learner = await signInAs('learner');
  await signInAs('it-admin');
  await page.goto(PLACE);
  const turn = main.getByRole('switch', { name: 'Messages between people' });
  await expect(turn).not.toBeChecked();
  await takePicture(page, 'messages-admin-1-off');

  await turn.click();
  const question = page.getByRole('alertdialog', { name: 'Turn on messages?' });
  await expect(question).toBeVisible();
  await takePicture(page, 'messages-admin-2-question');

  await question.getByRole('button', { name: 'Turn on' }).click();
  await expect(main.getByText('Nothing reported')).toBeVisible();
  await expect(question).toHaveCount(0);
  await expect(turn).toBeChecked();
  await takePicture(page, 'messages-admin-3-on');

  await write(request, learner, 'author', 'Can you help me with the checklist?');
  await write(request, author, 'learner', 'Which part?');
  await write(request, learner, 'author', 'The last page. I can’t find the form.');
  await report(request, learner, await write(request, author, 'learner', BAD));
  await page.goto(PLACE);
  const reported = main.getByText(BAD);
  await expect(reported).toBeVisible();
  await takePicture(page, 'messages-admin-4-report', reported);
});
