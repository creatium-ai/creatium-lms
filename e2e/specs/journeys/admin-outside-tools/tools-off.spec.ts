import { expect, test } from '../../../fixtures/test';
import { atEverySize } from '../../../helpers/every-size';
import { noMockApi } from '../../../helpers/mock-api';
import { controlOutsideTools } from '../../../helpers/outside-tools-api';
import { toolCourses } from '../../../helpers/tool-course-api';
import { COURSES } from '../../../mock-api/courses-data';
import { DIVIDED as D } from '../../../mock-api/modules-data';
import { CoursesPage } from '../../../pages/courses-page';
import { ModulesPage } from '../../../pages/modules-page';

const OFF = 'Outside tools are switched off on this server';
const LESSON = 'First practice call';

test.skip(noMockApi, 'the mock API switches the tools off');

test('no lesson with a tool can be added while tools are off, and the step says so', async ({
  page,
  request,
  signInAs,
}) => {
  await controlOutsideTools(request, await signInAs('admin'), 'off');
  const modules = new ModulesPage(page);
  await modules.open(COURSES.divided);
  const { courses } = modules;
  await courses.startItem(D.practice, 'Outside tool');
  const { dialog } = courses;
  await atEverySize(page, async () => {
    await expect(dialog.getByText(OFF)).toBeVisible();
    await expect(dialog.getByText('Whoever runs your server can switch them on.')).toBeVisible();
  });
  await expect(courses.dialogButton('Add tool')).toHaveCount(0);
});

test('a lesson added just before is named when it is not saved, and stays', async ({
  page,
  request,
  signInAs,
}) => {
  const token = await signInAs('admin');
  const modules = new ModulesPage(page);
  const { courses } = modules;
  await modules.open(COURSES.divided);
  await courses.startItem(D.practice, 'Outside tool');
  await courses.dialogField('Name').fill(LESSON);
  await courses.dialogButton('Add tool').click();
  await courses.dialogButton('Done').click();
  await controlOutsideTools(request, token, 'off');
  await modules.next.click();
  await expect(courses.main).toContainText(`“${LESSON}” opens an outside tool, and those are`);
  await expect(modules.item(LESSON)).toBeVisible();
});

test('a course that is a tool keeps it, and no other can be chosen or added', async ({
  page,
  request,
  signInAs,
}) => {
  const token = await signInAs('it-admin');
  const { addTool, addCourse } = toolCourses(request, token);
  const id = await addCourse((await addTool('Quiz tool')).id, 'Practice call');
  await controlOutsideTools(request, token, 'off');
  const courses = new CoursesPage(page);
  await courses.openCourse(id);
  await courses.openTab('Details');
  await expect(courses.details.locator('dt:text-is("Outside tool") + dd')).toHaveText('Quiz tool');
  await courses.main.getByRole('button', { name: 'Change tool' }).click();
  const dialog = page.getByRole('dialog', { name: 'Change the outside tool' });
  await expect(dialog).toContainText(OFF);
  await expect(dialog.getByRole('button', { name: 'Save' })).toHaveCount(0);

  await page.goto('/admin/courses/library/tool');
  await atEverySize(page, async () => {
    await expect(page.getByText(OFF)).toBeVisible();
    await expect(page.getByRole('link', { name: 'Back to the library' })).toBeVisible();
  });
});
