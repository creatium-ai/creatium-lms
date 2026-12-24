import { expect, test } from '../../../fixtures/test';
import { expectNoA11yViolations } from '../../../helpers/a11y';
import { expectNoHorizontalOverflow } from '../../../helpers/layout';
import { noMockApi } from '../../../helpers/mock-api';
import { UNITS } from '../../../mock-api/org-tree-data';
import { OrgTreePage } from '../../../pages/org-tree-page';

const TAKEN = 'already has this name';

test.skip(noMockApi, 'signing in needs the mock API');

/** Each way to name a team, with names that others in the same place have, and one that is free. */
const WAYS = [
  {
    title: 'adding a team',
    start: (org: OrgTreePage) => org.button('Add team').click(),
    send: 'Add',
    taken: ['Support', 'Finance'],
    free: 'Legal',
  },
  {
    title: 'adding a team inside another',
    unit: UNITS.sales,
    start: (org: OrgTreePage) => org.choose('Add a team inside'),
    send: 'Add',
    taken: ['Enterprise', 'Mid-market'],
    free: 'Partners',
  },
  {
    title: 'renaming a team',
    unit: UNITS.facilities,
    start: (org: OrgTreePage) => org.choose('Rename'),
    send: 'Save name',
    taken: ['Support', 'Finance'],
    free: 'Buildings',
  },
];

for (const { title, unit, start, send, taken, free } of WAYS) {
  test(`${title}: the warning about a taken name goes when the name is edited`, async ({
    page,
    signInAs,
  }) => {
    const org = new OrgTreePage(page);
    const warning = org.dialog().getByRole('alert');
    await signInAs('it-admin');
    await org.open(unit);
    await start(org);

    for (const name of taken) {
      await test.step(`"${name}" is refused, and an edit takes the warning away`, async () => {
        await org.nameField.fill(name);
        await org.dialogButton(send).click();
        await expect(warning).toContainText(TAKEN);
        await expectNoA11yViolations(page);
        await expectNoHorizontalOverflow(page);
        await org.nameField.press('End');
        await org.nameField.press('Backspace');
        await expect(warning).toHaveCount(0);
      });
    }

    await test.step('a free name is taken, and the team is there', async () => {
      await org.nameField.fill(free);
      await org.dialogButton(send).click();
      await expect(org.dialog()).toHaveCount(0);
      await expect(org.card(free)).toBeVisible();
      await expectNoHorizontalOverflow(page);
    });
  });
}
