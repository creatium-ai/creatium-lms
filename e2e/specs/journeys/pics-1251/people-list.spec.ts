import { expect, test } from '../../../fixtures/learner';
import { noMockApi } from '../../../helpers/mock-api';
import { pick, rowOf, TOOLS_PATH } from './add-on';
import { takePicture } from './take-picture';

const TOOL = 'Practice coach';

test.skip(noMockApi, 'signs in through the mock API');

test('pictures of a tool that may read who is in a course', async ({ page, signInAs }) => {
  const dialog = page.getByRole('dialog');
  const box = (name: string) => dialog.getByRole('checkbox', { name, exact: true });
  await signInAs('it-admin');
  await page.goto(TOOLS_PATH);
  await pick(page, TOOL, 'Edit');
  await expect(box('Read who is in a course')).not.toBeChecked();
  await takePicture(page, 'people-1-off', box('Read who is in a course'));

  await box('Read who is in a course').check();
  await box('Email addresses too').check();
  await takePicture(page, 'people-2-with-emails', box('Email addresses too'));

  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(rowOf(page, TOOL)).toContainText('Reads the names and email addresses in a course');
  await takePicture(page, 'people-3-in-the-list', rowOf(page, TOOL));
});
