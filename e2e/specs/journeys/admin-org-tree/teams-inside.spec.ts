import { expect, test } from '../../../fixtures/test';
import { expectNoA11yViolations } from '../../../helpers/a11y';
import { expectNoHorizontalOverflow } from '../../../helpers/layout';
import { noMockApi } from '../../../helpers/mock-api';
import { expectSound } from '../../../helpers/sound';
import { expectTouchTarget } from '../../../helpers/targets';
import { UNITS } from '../../../mock-api/org-tree-data';
import { OrgTreePage } from '../../../pages/org-tree-page';

const FIRST_PAGE = 25;
const REGIONS = 40;
const SIZES = [
  { width: 360, height: 800 },
  { width: 768, height: 1024 },
  { width: 1440, height: 900 },
];

test.skip(noMockApi, 'signing in needs the mock API');

test('the teams inside a team are links to their own pages, down to the last one', async ({
  page,
  signInAs,
}) => {
  const org = new OrgTreePage(page);
  await signInAs('it-admin');
  await org.open(UNITS.engineering);
  await expect(org.teamsInside).toHaveText(['Platform', 'Web']);
  await expectSound(page);

  await org.teamInside('Platform').click();
  await expect(page).toHaveURL(new RegExp(`unit=${UNITS.platform}$`));
  await expect(org.card('Platform')).toBeVisible();
  await expect(org.teamsInside).toHaveText(['Site reliability']);

  await org.teamInside('Site reliability').focus();
  await page.keyboard.press('Enter');
  await expect(org.card('Site reliability')).toContainText('Engineering / Platform');
  await expect(org.teamsInsideLine).toHaveCount(0);

  await page.goBack();
  await expect(org.card('Platform')).toBeVisible();
});

test('forty teams inside take one line until they are asked for', async ({
  page,
  signInAs,
  isMobile,
}) => {
  const org = new OrgTreePage(page);
  await signInAs('it-admin');
  await org.open(UNITS.operations);
  await expect(org.teamsInsideLine).toContainText('Region 01 and 39 more');
  await expect(org.teamsInside).toHaveCount(0);

  await org.teamsInsideLine.click();
  await expect(org.teamsInside).toHaveCount(FIRST_PAGE);
  if (isMobile) {
    await expectTouchTarget(org.teamsInsideLine, 'the line');
    await expectTouchTarget(org.teamInside('Region 01').locator('..'), 'a team inside');
  }
  await org.button('Show more teams').click();
  await expect(org.teamsInside).toHaveCount(REGIONS);
  await expect(org.teamInside('Region 26')).toBeFocused();
  await expectSound(page);
});

test('the teams inside fit a phone, a tablet and a desktop', async ({
  page,
  signInAs,
  isMobile,
}) => {
  test.skip(isMobile, 'sets its own sizes');
  const org = new OrgTreePage(page);
  await signInAs('it-admin');
  for (const size of SIZES) {
    await page.setViewportSize(size);
    // One of its two teams has the longest name there is.
    await org.open(UNITS.support);
    await expect(org.teamsInside).toHaveCount(2);
    await expectNoHorizontalOverflow(page);
    await expectNoA11yViolations(page);
  }
});
