import { expect, test } from '../../../fixtures/test';
import { controlCourses } from '../../../helpers/courses-api';
import { atEverySize } from '../../../helpers/every-size';
import { noMockApi } from '../../../helpers/mock-api';
import { moveLessonElsewhere, removeModuleElsewhere } from '../../../helpers/modules-elsewhere';
import { expectSound } from '../../../helpers/sound';
import { COURSES } from '../../../mock-api/courses-data';
import { DIVIDED as D } from '../../../mock-api/modules-data';
import { ModulesPage } from '../../../pages/modules-page';

const ID = COURSES.divided;
const EXTRA = 'Extra lessons';

test.skip(noMockApi, 'signs in through the mock API');

test('a lesson that two people moved to different modules is named', async ({
  page,
  request,
  signInAs,
  isMobile,
}) => {
  test.slow();
  const modules = new ModulesPage(page);
  const { courses } = modules;
  const token = await signInAs('author');
  await controlCourses(request, token, { op: 'add_module', id: ID, title: EXTRA });
  await modules.open(ID);
  await modules.choose(modules.itemMenu(D.tour), 'Move to another module');
  await courses.dialogButton('Move').click();
  await moveLessonElsewhere(request, token, { course: ID, lesson: D.tour, to: EXTRA });
  await modules.next.click();

  const alert = courses.main.getByRole('alert');
  await expect(alert).toContainText(
    `They also changed, moved or removed “${D.tour}”, and yours is shown.`,
  );
  const mine = [[D.basics, D.welcome], [D.practice, D.lab, D.tour], [EXTRA]] as const;
  await modules.expectOutline(mine);
  await expectSound(page);
  if (!isMobile) {
    await atEverySize(page, () => expect(alert).toContainText(D.tour));
  }

  await modules.next.click();
  await expect(courses.heading('Review and publish')).toBeVisible();
  await modules.open(ID);
  await modules.expectOutline(mine);
});

test('a lesson moved to a module that someone else removed is named', async ({
  page,
  request,
  signInAs,
  isMobile,
}) => {
  test.slow();
  const modules = new ModulesPage(page);
  const { courses } = modules;
  const token = await signInAs('author');
  await controlCourses(request, token, { op: 'add_module', id: ID, title: EXTRA });
  await modules.open(ID);
  await modules.choose(modules.itemMenu(D.tour), 'Move to another module');
  await courses.dialog.getByRole('combobox', { name: 'Module' }).click();
  await courses.option(`Module 3: ${EXTRA}`).click({ scroll: 'none' });
  await courses.dialogButton('Move').click();
  await modules.expectOutline([
    [D.basics, D.welcome],
    [D.practice, D.lab],
    [EXTRA, D.tour],
  ]);
  await removeModuleElsewhere(request, token, { course: ID, module: EXTRA });
  await modules.next.click();

  const alert = courses.main.getByRole('alert');
  await expect(alert).toContainText(
    `You moved “${D.tour}” to a module that is full or was removed, so that move was not kept.`,
  );
  await modules.expectOutline([
    [D.basics, D.welcome, D.tour],
    [D.practice, D.lab],
  ]);
  await expectSound(page);
  if (!isMobile) {
    await atEverySize(page, () => expect(alert).toContainText(D.tour));
  }
});
