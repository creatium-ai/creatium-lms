import { expect, test } from '../../../fixtures/test';
import { noMockApi } from '../../../helpers/mock-api';
import { GENERATED_IDS } from '../../../mock-api/courses-data';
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
