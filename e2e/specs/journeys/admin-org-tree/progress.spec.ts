import { expect, test } from '../../../fixtures/test';
import { noMockApi } from '../../../helpers/mock-api';
import { expectSound } from '../../../helpers/sound';
import { OrgTreePage } from '../../../pages/org-tree-page';

const SHARE = /\d+% done/;
const WITH_INSIDE = /\d+% done with the teams inside$/;

test.skip(noMockApi, 'signing in needs the mock API');

test('each team card says how much of its courses is done', async ({ page, signInAs }) => {
  const org = new OrgTreePage(page);
  await signInAs('it-admin');
  await org.open();
  await expect(org.row('Engineering')).toContainText(WITH_INSIDE);
  await expect(org.row('Contractors')).toContainText(/\d+% done$/);
  await expect(org.row('Facilities')).toContainText(/No courses yet$/);
  await expect(org.row('Engineering').locator('[aria-hidden]:has(> i)')).toBeVisible();
  await expectSound(page);

  await test.step('an open team is a heading, and those inside it have their own share', async () => {
    await org.toggle('Engineering').click();
    await expect(org.row('Web')).toContainText(SHARE);
    await expect(org.row('Engineering')).not.toContainText(SHARE);
    await expectSound(page);
  });
});

test('a manager sees the share of the teams inside their own', async ({ page, signInAs }) => {
  const org = new OrgTreePage(page);
  await signInAs('unit-manager');
  await org.open();
  await org.toggle('Engineering').click();
  await expect(org.row('Platform')).toContainText(WITH_INSIDE);
  await expect(org.row('Web')).toContainText(/No courses yet$/);
  await expectSound(page);
});
