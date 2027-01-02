// An author chooses how learners see the lessons of a course, and looks at it as they will.
import { expect, test } from '../../../fixtures/learner';
import { expectNoA11yViolations } from '../../../helpers/a11y';
import { changeElsewhere } from '../../../helpers/courses-api';
import { expectNoHorizontalOverflow } from '../../../helpers/layout';
import { pickTheme } from '../../../helpers/learner-theme';
import { noMockApi } from '../../../helpers/mock-api';
import { COURSES } from '../../../mock-api/courses-data';
import { DIVIDED } from '../../../mock-api/modules-data';
import { CoursesPage } from '../../../pages/courses-page';
import { LearnerModulesPage } from '../../../pages/learner-modules-page';

const ID = COURSES.divided;

test.skip(noMockApi, 'signs in through the mock API');

test('one module at a time is saved, and is what the preview shows', async ({ page, signInAs }) => {
  const courses = new CoursesPage(page);
  const learner = new LearnerModulesPage(page);
  await signInAs('author');

  await test.step('it is chosen in the details of the course', async () => {
    await page.goto(`/admin/courses/${ID}/edit`);
    const choice = courses.main.getByRole('radio', { name: 'One module at a time' });
    await expect(courses.main.getByRole('radio', { name: 'List of modules' })).toBeChecked();
    await choice.check();
    await courses.main.getByRole('button', { name: 'Save changes' }).click();
    await expect(page).toHaveURL(new RegExp(`/admin/courses/${ID}$`));
  });

  await test.step('the first module is open, with the way to the next', async () => {
    await page.goto(`/courses/${ID}/preview`);
    await expect(learner.link(new RegExp(DIVIDED.welcome)).first()).toBeVisible();
    await expect(learner.main.getByText(/^Module 1 of \d+$/)).toBeVisible();
    await expectNoA11yViolations(page);
    await expectNoHorizontalOverflow(page);
  });

  await test.step('a key leads to the next module, and its name takes the focus', async () => {
    const next = learner.button(/^Next module/);
    // A key pressed before the page is alive does nothing. At the last module the button is gone.
    await expect(async () => {
      if ((await next.count()) > 0) {
        await next.press('Enter', { timeout: 1000 });
      }
      await expect(learner.main.getByText('Module 2 of 2')).toBeVisible({ timeout: 1000 });
    }).toPass({ timeout: 15_000 });
    const name = learner.main.getByRole('heading', {
      level: 3,
      name: new RegExp(DIVIDED.practice),
    });
    await expect(name).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(learner.link(new RegExp(DIVIDED.lab))).toBeFocused();
  });
});

const WIDTHS = [
  { name: 'phone', width: 390, height: 844 },
  { name: 'desktop', width: 1440, height: 900 },
];

// The pictures of the three layouts are attached to the results of this test.
for (const look of ['paper', 'atlas'] as const) {
  test(`${look}: each layout on a phone and on a computer`, async ({
    page,
    request,
    signInAs,
  }, testInfo) => {
    test.slow();
    const learner = new LearnerModulesPage(page);
    await pickTheme(request, await signInAs('it-admin'), look);
    const token = await signInAs('author');
    for (const outlineLayout of ['modules', 'one_module', 'lessons'] as const) {
      await changeElsewhere(request, token, ID, { inOrder: true, outlineLayout });
      for (const { name, ...size } of WIDTHS) {
        await test.step(`${outlineLayout}, ${name}`, async () => {
          await page.setViewportSize(size);
          await page.goto(`/courses/${ID}/preview`);
          // In a list of modules every lesson starts out of sight, and in one list none does.
          const shown = { modules: 0, one_module: 2, lessons: 3 }[outlineLayout];
          const rows = learner.main
            .getByRole('region', { name: 'Curriculum' })
            .getByRole('listitem');
          await expect(learner.main.getByRole('heading', { name: 'Curriculum' })).toBeVisible();
          await expect(rows).toHaveCount(shown);
          await expectNoA11yViolations(page);
          await expectNoHorizontalOverflow(page);
          const picture = `${look}-${outlineLayout}-${name}.png`;
          const path = testInfo.outputPath(picture);
          await page.screenshot({ path, fullPage: true });
          await testInfo.attach(picture, { path, contentType: 'image/png' });
        });
      }
    }
  });
}
