import { expect, test } from '../../../fixtures/learner';
import { addonAt } from '../../../helpers/add-on-file';
import { noMockApi } from '../../../helpers/mock-api';
import { delistAddon } from '../../../helpers/outside-tools-api';
import { install, LAB, LAB_HOST, labFile, openTools, pick, QUIZ, QUIZ_HOST, rowOf } from './add-on';
import { takePicture } from './take-picture';

test.skip(noMockApi, 'signs in through the mock API');

test('pictures of an add-on that is paused, turned back on and removed', async ({
  page,
  request,
  signInAs,
}) => {
  const question = page.getByRole('alertdialog');
  const answer = (name: string) => question.getByRole('button', { name, exact: true });
  const quiz = rowOf(page, QUIZ);
  // The first one is only read out.
  const said = (text: string) => page.getByText(text).last();
  const token = await signInAs('it-admin');
  await openTools(page, request, token);
  await install(page, addonAt(QUIZ_HOST));
  await install(page, labFile());

  await pick(page, QUIZ, 'Pause');
  await expect(question.getByText(/^Nobody can open it/)).toBeVisible();
  await takePicture(page, 'stop-1-before-pause');
  await answer('Pause').click();
  await expect(question).toHaveCount(0);
  await expect(quiz).toContainText('Paused: it does nothing until you turn it back on');
  await takePicture(page, 'stop-2-paused', said('The add-on is paused.'));

  await delistAddon(request, token, LAB_HOST);
  await page.reload();
  const warning = page.getByText(`Your server no longer allows ${LAB}.`);
  await expect(warning).toBeVisible();
  await expect(quiz).toContainText('Paused');
  await expect(rowOf(page, LAB)).toContainText('Stopped: your server no longer allows it');
  await takePicture(page, 'stop-3-list-warning', warning);
  await takePicture(page, 'stop-4-list-paused-and-stopped', quiz);

  await pick(page, QUIZ, 'Turn back on');
  await expect(question.getByRole('checkbox')).not.toBeChecked();
  await takePicture(page, 'stop-5-before-turning-on');
  await answer('Turn back on').click();
  await expect(question).toHaveCount(0);
  await expect(quiz).not.toContainText('Paused');
  await takePicture(page, 'stop-6-back-on', said('The add-on is back on.'));

  await pick(page, QUIZ, 'Remove');
  await expect(question.getByText(/^This removes its access/)).toBeVisible();
  await takePicture(page, 'stop-7-before-removing');
  await answer('Remove tool').click();
  await expect(quiz).toHaveCount(0);
  await takePicture(page, 'stop-8-removed', said('The tool was removed.'));
});
