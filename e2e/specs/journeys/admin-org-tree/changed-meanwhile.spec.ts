import { expect, test } from '../../../fixtures/test';
import { atEverySize } from '../../../helpers/every-size';
import { noMockApi } from '../../../helpers/mock-api';
import { controlOrgTree } from '../../../helpers/org-tree-api';
import { UNITS } from '../../../mock-api/org-tree-data';
import { OrgTreePage } from '../../../pages/org-tree-page';

test.skip(noMockApi, 'signing in needs the mock API');
test.slow();

test('a team someone else renamed meanwhile gets the new name on purpose', async ({
  page,
  request,
  signInAs,
  isMobile,
}) => {
  const org = new OrgTreePage(page);
  const token = await signInAs('it-admin');
  await org.open(UNITS.finance);
  await org.choose('Rename');
  const patch = { name: 'Finance and tax' };
  await controlOrgTree(request, token, { op: 'edit', id: UNITS.finance, patch });

  await org.nameField.fill('Money');
  await org.dialogButton('Save name').click();

  const alert = org.dialog().getByRole('alert');
  await expect(alert).toContainText('Someone else changed this team meanwhile');
  await expect(alert).toContainText('Name is now “Finance and tax”.');
  await expect(org.nameField).toHaveValue('Money');
  if (!isMobile) {
    await atEverySize(page, () => expect(org.dialogButton('Save name')).toBeVisible());
  }

  await org.dialogButton('Save name').click();
  await expect(org.dialog()).toHaveCount(0);
  await expect(org.card('Money')).toBeVisible();
});

test('a team someone else moved meanwhile goes to the chosen place on purpose', async ({
  page,
  request,
  signInAs,
  isMobile,
}) => {
  const org = new OrgTreePage(page);
  const token = await signInAs('it-admin');
  await org.open(UNITS.finance);
  await org.choose('Move');
  await org.placeSearch.fill('engineering');
  await org.place(/^Engineering/).click();
  const patch = { parentId: UNITS.sales };
  await controlOrgTree(request, token, { op: 'edit', id: UNITS.finance, patch });

  await org.dialogButton('Move team').click();

  const alert = org.dialog().getByRole('alert');
  await expect(alert).toContainText('Its place is now “Sales”.');
  await expect(org.place(/^Engineering/)).toHaveAttribute('aria-checked', 'true');
  if (!isMobile) {
    await atEverySize(page, () => expect(org.dialogButton('Move team')).toBeVisible());
  }

  await org.dialogButton('Move team').click();
  await expect(org.dialog()).toHaveCount(0);
  await expect(org.card('Finance')).toContainText('Engineering');
});
