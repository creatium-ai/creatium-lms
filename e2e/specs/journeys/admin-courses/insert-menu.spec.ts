import { expect, test } from '../../../fixtures/test';
import { noMockApi } from '../../../helpers/mock-api';
import { addWrittenLesson } from '../../../helpers/written-page';
import { COURSES } from '../../../mock-api/courses-data';
import { ModulesPage } from '../../../pages/modules-page';

test.skip(noMockApi, 'signs in through the mock API');
test.skip(({ isMobile }) => isMobile, 'a phone has one menu for everything, which scrolls');

test('Insert shows all it has where there is room, and stays in a low window', async ({
  page,
  request,
  signInAs,
}) => {
  const token = await signInAs('author');
  const courseId = COURSES.divided;
  const { title } = await addWrittenLesson(page, request, { token, courseId, title: 'Steps' });
  const modules = new ModulesPage(page);
  await modules.open(courseId);
  await modules.choose(modules.itemMenu(title), 'Change');
  const writer = page.getByRole('dialog', { name: 'Write a page' });
  const insert = writer.getByRole('button', { name: 'Insert', exact: true });
  const items = page.getByRole('menuitem');

  await page.setViewportSize({ width: 1280, height: 900 });
  await insert.click();
  await expect(items.first()).toBeInViewport({ ratio: 1 });
  await expect(items.last()).toBeInViewport({ ratio: 1 });
  await page.keyboard.press('Escape');

  await page.setViewportSize({ width: 1280, height: 500 });
  await insert.click();
  await page.keyboard.press('End');
  await expect(items.last()).toBeFocused();
  await expect(items.last()).toBeInViewport({ ratio: 1 });
});
