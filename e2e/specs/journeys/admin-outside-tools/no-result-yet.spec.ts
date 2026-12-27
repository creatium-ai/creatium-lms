import { expect, test } from '../../../fixtures/test';
import { atEverySize } from '../../../helpers/every-size';
import { noMockApi } from '../../../helpers/mock-api';
import { controlOutsideTools } from '../../../helpers/outside-tools-api';
import { toolCourses } from '../../../helpers/tool-course-api';
import { COURSES } from '../../../mock-api/courses-data';
import { DIVIDED as D } from '../../../mock-api/modules-data';
import { ModulesPage } from '../../../pages/modules-page';

const LESSON = 'First practice call';
const WHY = 'Until one does, the next lesson stays locked.';
const EDIT = `/admin/courses/${COURSES.divided}/edit`;

test.skip(noMockApi, 'the mock API gives a tool that never sent a result');

test('an author hears that a tool without a result can lock the next lesson', async ({
  page,
  request,
  signInAs,
}) => {
  // Two places, each at every size.
  test.slow();
  const token = await signInAs('it-admin');
  await controlOutsideTools(request, token, 'no_tools');
  await toolCourses(request, token).addTool('Quiz tool');
  const modules = new ModulesPage(page);
  const { courses } = modules;
  const order = page.getByRole('switch', { name: 'Lessons open in order' });

  await page.goto(EDIT);
  await order.click();
  await expect(page.getByText(WHY)).toHaveCount(0);
  await courses.main.getByRole('button', { name: 'Save changes' }).click();
  await expect(page).not.toHaveURL(EDIT);

  await modules.open(COURSES.divided);
  await courses.startItem(D.basics, 'Outside tool');
  await atEverySize(page, () =>
    expect(courses.dialog.getByText(`No result has come from this tool yet. ${WHY}`)).toBeVisible(),
  );
  await courses.dialogField('Name').fill(LESSON);
  await courses.dialogButton('Add tool').click();
  await courses.dialogButton('Done').click();
  await modules.next.click();
  await expect(courses.heading('Review and publish')).toBeVisible();

  await page.goto(EDIT);
  // The page comes in as a hidden part first, so only the form that is shown counts.
  const form = page.getByRole('form', { name: 'Change Joining the team' });
  const told = form.getByText(`No result has come from Quiz tool yet. ${WHY}`);
  await atEverySize(page, () => expect(told).toBeVisible());
  await order.click();
  await expect(told).toHaveCount(0);
});
