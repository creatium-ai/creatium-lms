import { expect, test } from '../../../fixtures/learner';
import { controlAiProviders } from '../../../helpers/ai-provider-api';
import { noMockApi } from '../../../helpers/mock-api';
import { takePicture } from './take-picture';

const TOOL = 'Practice coach';

test.skip(noMockApi, 'signs in through the mock API');

test('picture of the switch for a lesson in short', async ({ page, request, signInAs }) => {
  const body = { model: 'lesson-model', key: 'test-key-0001' };
  await controlAiProviders(request, await signInAs('it-admin'), { provider: 'openai', body });
  await page.goto('/admin/settings/ai');
  const name = 'Learners can ask for a short explanation of a lesson';
  const toggle = page.getByRole('main').getByRole('switch', { name });
  await expect(toggle).toBeEnabled();
  await takePicture(page, 'short-3-admin-switch', toggle);
});

test('picture of a tool that may read who is in its course', async ({ page, signInAs }) => {
  await signInAs('it-admin');
  await page.goto('/admin/settings/outside-tools');
  await page.getByRole('button', { name: `Actions for ${TOOL}` }).click();
  await page.getByRole('menuitem', { name: 'Edit' }).click();
  const dialog = page.getByRole('dialog');
  const reads = dialog.getByRole('checkbox', { name: 'Read who is in a course', exact: true });
  await reads.check();
  await expect(dialog.getByRole('checkbox', { name: 'Email addresses too' })).toBeVisible();
  await takePicture(page, 'people-1-tool', reads);
});
