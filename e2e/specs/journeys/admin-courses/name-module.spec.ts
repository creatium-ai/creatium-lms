import { expect, test } from '../../../fixtures/test';
import { noMockApi } from '../../../helpers/mock-api';
import { expectSound } from '../../../helpers/sound';
import { ModulesPage } from '../../../pages/modules-page';

test.skip(noMockApi, 'signs in through the mock API');

test('the name of a module starts empty, and later a press only sets the cursor', async ({
  page,
  signInAs,
}) => {
  const modules = new ModulesPage(page);
  const name = modules.name(1);
  await signInAs('author');
  await modules.courses.startCourse('Sales onboarding');
  await modules.courses.addPage('https://learn.example.org/basics');
  await expect(name).toHaveValue('');
  await expect(name).toHaveAttribute('placeholder', 'Module name (optional)');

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

test('modules without a name are called by their place, before and after they are saved', async ({
  page,
  signInAs,
}) => {
  const modules = new ModulesPage(page);
  const { courses } = modules;
  const curriculum = courses.main.getByRole('region', { name: 'Curriculum' });
  const headings = [/^Module 1The basics/, /^Module 21 lesson$/];
  await signInAs('author');
  await courses.startCourse('Lifting and carrying');
  await courses.addPage('https://learn.example.org/lift', 'Module 1', 'Before you lift');
  await courses.button('New module').click();
  await expect(modules.name(2)).toBeFocused();
  await courses.addPage('https://learn.example.org/trolley', 'Module 2', 'Using a trolley');
  await modules.name(1).fill('The basics');
  await expectSound(page);

  await courses.toPreview('Lifting and carrying');
  await expect(curriculum.getByRole('heading', { level: 3 })).toHaveText(headings);
  await courses.button(/^Save/).click();
  await expect(courses.main.getByText(/Course saved as a draft/)).toBeVisible();
  await expect(curriculum.getByRole('button', { name: /Module 2/ })).toBeVisible();
  await expect(courses.main).not.toContainText('Untitled');
  await expectSound(page);

  await courses.link('Edit content').click();
  await modules.expectOutline([
    ['The basics', 'Before you lift'],
    ['', 'Using a trolley'],
  ]);
  await expect(modules.moduleMenu(2)).toBeVisible();
});
