import { expect, test } from '../../../fixtures/test';
import { noMockApi } from '../../../helpers/mock-api';
import { expectNoHorizontalOverflow } from '../../../helpers/layout';
import { COURSES, GENERATED_IDS } from '../../../mock-api/courses-data';
import { ModulesPage } from '../../../pages/modules-page';

test.skip(noMockApi, 'signs in through the mock API');

// Published and made of modules: its content page is headed by the path to the course.
const COURSE = GENERATED_IDS[1] ?? '';

for (const width of [768, 1024, 1366]) {
  test(`at ${width} wide the LMS's name is not drawn over the path`, async ({ page, signInAs }) => {
    await page.setViewportSize({ width, height: 800 });
    await signInAs('author');
    await new ModulesPage(page).open(COURSE);
    const name = page.getByText('Your LMS', { exact: true });
    const path = page.getByRole('link', { name: 'Courses', exact: true });
    await expect(name).toBeVisible();
    const corner = await name.boundingBox();
    const first = await path.boundingBox();
    const isApart =
      !!corner &&
      !!first &&
      (first.y >= corner.y + corner.height || first.x >= corner.x + corner.width);
    expect(isApart).toBe(true);
  });
}

const NAMES = [
  { name: 'a short', id: COURSE },
  { name: 'a very long', id: COURSES.longTitle },
];

for (const { name, id } of NAMES) {
  for (const width of [360, 390, 768]) {
    test(`at ${width} wide the path to ${name} course name keeps clear of the close button`, async ({
      page,
      signInAs,
    }) => {
      await page.setViewportSize({ width, height: 800 });
      await signInAs('author');
      await new ModulesPage(page).open(id);
      const close = await page
        .getByRole('link', { name: 'Leave this course', exact: true })
        .boundingBox();
      const crumbs = page.getByRole('navigation', { name: 'Breadcrumb' }).getByRole('listitem');
      await expect(crumbs).toHaveCount(3);
      for (const crumb of await crumbs.all()) {
        const box = await crumb.boundingBox();
        const isClear =
          !!box &&
          !!close &&
          (box.x + box.width <= close.x ||
            box.y >= close.y + close.height ||
            box.y + box.height <= close.y);
        expect(isClear).toBe(true);
      }
      await expectNoHorizontalOverflow(page);
    });
  }
}
