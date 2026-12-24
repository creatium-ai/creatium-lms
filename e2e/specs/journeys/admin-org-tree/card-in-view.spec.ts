import { expect, test } from '../../../fixtures/test';
import { noMockApi } from '../../../helpers/mock-api';
import { OrgTreePage } from '../../../pages/org-tree-page';

const LOW = 'Region 01, site 25';
// All of it, give or take a rounded pixel.
const FULLY = 0.99;

test.skip(noMockApi, 'signing in needs the mock API');

/** Opens Operations and its first region: more than fifty rows, far more than a window holds. */
async function openLongTree(org: OrgTreePage): Promise<void> {
  await org.open();
  await org.toggle('Operations').click();
  await org.toggle('Region 01').click();
  await org.row(LOW).scrollIntoViewIfNeeded();
}

test('a unit low in a long tree opens at its top, and the way back returns to its row', async ({
  page,
  signInAs,
}) => {
  const org = new OrgTreePage(page);
  await signInAs('it-admin');
  await openLongTree(org);
  await org.row(LOW).click();
  await expect(org.card(LOW)).toBeVisible();
  await expect(org.tree).toBeHidden();
  await expect(org.back).toBeInViewport({ ratio: FULLY });
  await expect(org.button('Rename')).toBeInViewport({ ratio: FULLY });
  await org.back.click();
  await expect(org.row(LOW)).toBeFocused();
  await expect(org.row(LOW)).toBeInViewport({ ratio: FULLY });
});
