import { expect, test } from '../../../fixtures/test';
import { controlAiProviders } from '../../../helpers/ai-provider-api';
import { expectSound } from '../../../helpers/sound';

const LABEL = 'Learners can ask for a short explanation of a lesson';

test('an admin lets learners have a lesson explained', async ({ page, signInAs, request }) => {
  const token = await signInAs('it-admin');
  await page.goto('/admin/settings/ai');
  const toggle = page.getByRole('main').getByRole('switch', { name: LABEL });
  // Nobody to ask yet.
  await expect(toggle).toBeDisabled();
  const body = { model: 'lesson-model', key: 'test-key-0001' };
  await controlAiProviders(request, token, { provider: 'openai', body });
  await page.reload();
  await expect(toggle).not.toBeChecked();
  await expect(page.getByText('uses its budget')).toBeVisible();
  const saved = page.waitForResponse((response) => response.request().method() === 'POST');
  await toggle.click();
  await saved;
  await expect(toggle).toBeChecked();
  await expectSound(page);
  await page.reload();
  await expect(toggle).toBeChecked();
});
