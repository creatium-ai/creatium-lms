import { expect, test } from '../../../fixtures/test';
import { noMockApi } from '../../../helpers/mock-api';
import { expectSound } from '../../../helpers/sound';
import { ModulesPage } from '../../../pages/modules-page';

test.skip(noMockApi, 'signs in through the mock API');

test('the first name typed takes the place of Untitled, and later a press only sets the cursor', async ({
  page,
  signInAs,
}) => {
  const modules = new ModulesPage(page);
  const name = modules.name(1);
  await signInAs('author');
  await modules.courses.startCourse('Sales onboarding');
  await modules.courses.addPage('https://learn.example.org/basics');
  await expect(name).toHaveValue('Untitled');

  await name.click();
  await page.keyboard.type('The basics');
  await expect(name).toHaveValue('The basics');
  await expectSound(page);

  await modules.courses.button('New module').focus();
  await name.click();
  const selected = await name.evaluate((field: HTMLInputElement) =>
    field.value.slice(field.selectionStart ?? 0, field.selectionEnd ?? 0),
  );
  expect(selected).toBe('');
});
