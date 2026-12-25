import type { Locator } from '@playwright/test';
import { expect, test } from '../../../fixtures/test';
import { noMockApi } from '../../../helpers/mock-api';
import { COURSES } from '../../../mock-api/courses-data';
import { DIVIDED as D } from '../../../mock-api/modules-data';
import { ModulesPage } from '../../../pages/modules-page';

test.skip(noMockApi, 'signs in through the mock API');

/** Whether the first letter is drawn whole: a rounded corner that clips it also takes its hits. */
const startsWhole = (line: Locator): Promise<boolean> =>
  line.evaluate((element) => {
    element.scrollIntoView({ block: 'center' });
    const range = document.createRange();
    range.selectNodeContents(element);
    const rects = [...range.getClientRects()];
    const corners = [
      [rects[0]?.left, rects[0]?.top],
      [rects.at(-1)?.left, rects.at(-1)?.bottom],
    ];
    return corners.every(([x = 0, y = 0], at) =>
      element.contains(document.elementFromPoint(x + 1, at === 0 ? y + 3 : y - 3)),
    );
  });

test('the first letters of the package part are not cut off', async ({ page, signInAs }) => {
  const modules = new ModulesPage(page);
  const { courses } = modules;
  await signInAs('author');
  await modules.open(COURSES.divided);
  await courses.startItem(D.practice);
  await courses.dialog.getByRole('radio', { name: 'A SCORM or cmi5 package' }).check();

  expect(await startsWhole(courses.dialog.getByText('Package file', { exact: true }))).toBe(true);
  expect(await startsWhole(courses.dialog.getByText(/^A zip for SCORM/))).toBe(true);
});
