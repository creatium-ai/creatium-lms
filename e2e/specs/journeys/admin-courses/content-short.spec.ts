import { expect, test } from '../../../fixtures/test';
import { expectNoHorizontalOverflow } from '../../../helpers/layout';
import { noMockApi } from '../../../helpers/mock-api';
import { GENERATED_IDS } from '../../../mock-api/courses-data';
import { ModulesPage } from '../../../pages/modules-page';

test.skip(noMockApi, 'signs in through the mock API');

// The shell switches to shorter padding in landscape. The editor must keep its whole header in view.
const landscape = { width: 844, height: 390 };
const sizes = [
  landscape,
  { width: 760, height: 499 },
  { width: 759, height: 499 },
  { width: 844, height: 500 },
  { width: 320, height: 568 },
];

for (const [index, name] of ['Steps', 'Breadcrumb'].entries()) {
  test(`the saved course shows its full ${name} on short screens`, async ({ page, signInAs }) => {
    await page.setViewportSize(landscape);
    await signInAs('author');
    await new ModulesPage(page).open(GENERATED_IDS[index] ?? '');
    const header = page.getByRole('navigation', { name, exact: true });
    for (const size of sizes) {
      await page.setViewportSize(size);
      await expect(header).toBeInViewport({ ratio: 1 });
      await expectNoHorizontalOverflow(page);
    }
  });
}
