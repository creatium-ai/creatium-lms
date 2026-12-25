import type { Page } from '@playwright/test';
import { expect, test } from '../../../fixtures/test';
import { atEverySize } from '../../../helpers/every-size';
import { controlOutsideTools } from '../../../helpers/outside-tools-api';
import { toolCourses } from '../../../helpers/tool-course-api';
import { COURSES } from '../../../mock-api/courses-data';
import { DIVIDED as D } from '../../../mock-api/modules-data';
import { ModulesPage } from '../../../pages/modules-page';

const TOOL = 'Practice coach';
const QUIZ = 'Quiz tool';
const LESSON = 'First practice call';

const toolField = (page: Page) =>
  page.getByRole('dialog').getByRole('combobox', { name: 'Outside tool' });

async function openStep(page: Page): Promise<ModulesPage> {
  const modules = new ModulesPage(page);
  await modules.open(COURSES.divided);
  await modules.courses.startItem(D.practice, 'Outside tool');
  return modules;
}

test.describe('an outside tool as a lesson', () => {
  test('is added to a module with a name, saved, and changed', async ({ page, signInAs }) => {
    await signInAs('admin');
    const modules = await openStep(page);
    const { courses } = modules;
    await expect(toolField(page)).toContainText(TOOL);
    await courses.dialogField('Name').fill(LESSON);
    await courses.dialogButton('Add tool').click();
    await expect(courses.dialog.getByText(`${LESSON} added to ${D.practice}.`)).toBeVisible();
    await courses.dialogButton('Done').click();
    await expect(modules.item(LESSON)).toContainText('Outside tool');
    await modules.next.click();
    await expect(courses.heading('Review and publish')).toBeVisible();

    await modules.open(COURSES.divided);
    await modules.choose(modules.itemMenu(LESSON), 'Change');
    await expect(toolField(page)).toContainText(TOOL);
    await expect(courses.dialogField('Link in the tool')).toHaveValue(
      'https://coach.example.org/lti/launch',
    );
    await courses.dialogField('Name').fill('Second practice call');
    await courses.dialogButton('Save').click();
    await expect(modules.item('Second practice call')).toContainText('Outside tool');
  });

  test('that was removed meanwhile is named, and nothing is lost', async ({
    page,
    request,
    signInAs,
  }) => {
    const api = toolCourses(request, await signInAs('admin'));
    const { id } = await api.addTool(QUIZ);
    const modules = await openStep(page);
    const { courses } = modules;
    await toolField(page).click();
    await page.getByRole('option', { name: QUIZ }).click();
    await courses.dialogButton('Add tool').click();
    await courses.dialogButton('Done').click();
    await api.removeTool(id);
    await modules.next.click();
    await expect(courses.main).toContainText(`The outside tool of “${QUIZ}” cannot be opened.`);
    await expect(modules.item(QUIZ)).toBeVisible();
  });

  test('has a way to Settings while there is none', async ({ page, request, signInAs }) => {
    await controlOutsideTools(request, await signInAs('admin'), 'no_tools');
    const { courses } = await openStep(page);
    const link = courses.dialog.getByRole('link', { name: /Open Settings/ });
    await expect(link).toHaveAttribute('href', '/admin/settings/outside-tools');
    await expect(courses.dialogButton('Add tool')).toHaveCount(0);
    await atEverySize(page, async () => {
      await expect(link).toBeVisible();
    });
  });

  test('fits every screen', async ({ page, signInAs }) => {
    await signInAs('admin');
    const { courses } = await openStep(page);
    await atEverySize(page, async () => {
      await expect(toolField(page)).toBeVisible();
      await expect(courses.dialogButton('Add tool')).toBeVisible();
    });
  });
});
