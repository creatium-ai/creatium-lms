import { expect, test } from '../../../fixtures/test';
import { controlCourses } from '../../../helpers/courses-api';
import { noMockApi } from '../../../helpers/mock-api';
import { expectSound } from '../../../helpers/sound';
import { COURSES } from '../../../mock-api/courses-data';
import { MANY_SCORES } from '../../../mock-api/scored-class';
import { CoursesPage, REPORT_PATH } from '../../../pages/courses-page';

const WINDOWS = [
  { width: 360, height: 800 },
  { width: 768, height: 1024 },
  { width: 1366, height: 768 },
];
const TO_THE_END = 5000;

test.skip(noMockApi, 'signs in through the mock API');

test('a long list of scores is read to its end, by wheel and by keyboard', async ({
  page,
  request,
  signInAs,
}) => {
  const courses = new CoursesPage(page);
  await controlCourses(request, await signInAs('admin'), { op: 'score' });
  await courses.open(`${REPORT_PATH}/${COURSES.manyModules}`);
  const open = courses.main.getByRole('button', { name: new RegExp(`^${MANY_SCORES} scores`) });
  const dialog = page.getByRole('dialog');
  const list = dialog.getByRole('region', { name: /^Scores of/ });
  const last = dialog.getByRole('cell', { name: `Lesson ${MANY_SCORES}`, exact: true });

  for (const window of WINDOWS) {
    await test.step(`${window.width} x ${window.height}`, async () => {
      await page.setViewportSize(window);
      await open.filter({ visible: true }).click();
      await expect(last).not.toBeInViewport();

      await dialog.getByRole('cell', { name: 'Lesson 1', exact: true }).hover();
      await page.mouse.wheel(0, TO_THE_END);
      await expect(last).toBeInViewport({ ratio: 1 });
      await page.mouse.wheel(0, -TO_THE_END);
      await expect(last).not.toBeInViewport();

      await dialog.getByRole('button', { name: 'Close' }).focus();
      await page.keyboard.press('Tab');
      await expect(list).toBeFocused();
      await page.keyboard.press('End');
      await expect(last).toBeInViewport({ ratio: 1 });
      await expectSound(page);
      await page.keyboard.press('Escape');
      await expect(dialog).toHaveCount(0);
    });
  }
});
