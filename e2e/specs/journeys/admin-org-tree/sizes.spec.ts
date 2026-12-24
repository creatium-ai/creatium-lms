import { expect, test } from '../../../fixtures/test';
import { expectNoHorizontalOverflow } from '../../../helpers/layout';
import { noMockApi } from '../../../helpers/mock-api';
import { expectTouchTarget, MIN_TOUCH_TARGET } from '../../../helpers/targets';
import { UNITS } from '../../../mock-api/org-tree-data';
import { OrgTreePage } from '../../../pages/org-tree-page';

const SIZES = [
  { name: 'the narrowest phone, or 400% zoom', width: 320, height: 640 },
  { name: 'a small phone', width: 360, height: 800 },
  { name: 'a phone', width: 390, height: 844 },
  { name: 'a phone on its side', width: 844, height: 390 },
  { name: 'a tablet', width: 768, height: 1024 },
  { name: 'a tablet on its side', width: 1024, height: 768 },
  { name: 'a small desktop', width: 1280, height: 720 },
  { name: 'a desktop', width: 1440, height: 900 },
  { name: 'a big desktop', width: 1920, height: 1080 },
];

const MIN_NAME_WIDTH = 120;
const MIN_NAME_WIDTH_BESIDE = 60;
// All of it, give or take a rounded pixel.
const FULLY = 0.99;

test.skip(noMockApi, 'signing in needs the mock API');
test.skip(({ isMobile }) => !isMobile, 'sets its own sizes, and thumbs need a touch screen');

for (const { name, width, height } of SIZES) {
  test(`the tree, a team and a dialog all fit ${name} (${width} x ${height})`, async ({
    page,
    signInAs,
  }) => {
    const org = new OrgTreePage(page);
    await page.setViewportSize({ width, height });
    await signInAs('it-admin');
    await org.open();
    await org.toggle('Engineering').click();
    await expect(org.row('Platform')).toBeVisible();
    await expectNoHorizontalOverflow(page);
    await expectTouchTarget(org.button('Add team'), 'add team');
    await expectTouchTarget(org.row('Platform'), 'a team');
    await expectTouchTarget(org.toggle('Platform'), 'open a team');
    await expectTouchTarget(org.search, 'search');

    await org.open(UNITS.longName);
    await expect(org.people.or(org.main.getByText('No one is in this team yet.'))).toBeVisible();
    await expect(org.chosen).toBeAttached();
    await expectNoHorizontalOverflow(page);

    await org.open(UNITS.support);
    await expectTouchTarget(org.addPeople, 'add people');
    await expectTouchTarget(org.more, 'the menu');
    await org.more.click();
    for (const action of ['Add a team inside', 'Rename', 'Move', 'Delete']) {
      await expectTouchTarget(org.entry(action), action);
    }
    await org.entry('Move').click();
    await expect(org.place(/^Finance/)).toBeVisible();
    await expect(org.dialogButton('Move team')).toBeInViewport({ ratio: FULLY });
    await expect(org.dialogButton('Cancel')).toBeInViewport({ ratio: FULLY });
    await expectNoHorizontalOverflow(page);
  });
}

test('the buttons that change a team are drawn at thumb size on a small phone', async ({
  page,
  signInAs,
}) => {
  const org = new OrgTreePage(page);
  await page.setViewportSize({ width: 360, height: 800 });
  await signInAs('it-admin');
  await org.open(UNITS.support);
  for (const button of [org.addPeople, org.more]) {
    const box = await button.boundingBox();
    expect(Math.round(box?.height ?? 0), 'drawn height').toBeGreaterThanOrEqual(MIN_TOUCH_TARGET);
  }
  await expectNoHorizontalOverflow(page);
});

test('fourteen levels down, a name still has room on a small phone', async ({ page, signInAs }) => {
  const org = new OrgTreePage(page);
  await page.setViewportSize({ width: 360, height: 800 });
  await signInAs('it-admin');
  await org.open(UNITS.deepest);
  await org.back.click();
  const row = org.row('Ledger level 14');
  await expect(row).toHaveAttribute('aria-level', '14');
  const name = await row.getByText('Ledger level 14').boundingBox();
  expect(name?.width ?? 0).toBeGreaterThan(MIN_NAME_WIDTH);
  await expectNoHorizontalOverflow(page);
});

test('turning the phone keeps the dialog and what was typed', async ({ page, signInAs }) => {
  const org = new OrgTreePage(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await signInAs('it-admin');
  await org.open(UNITS.support);
  await org.choose('Rename');
  await org.nameField.fill('Customer care');
  await page.setViewportSize({ width: 844, height: 390 });
  await expect(org.nameField).toHaveValue('Customer care');
  await expect(org.dialogButton('Save name')).toBeInViewport({ ratio: FULLY });
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(org.nameField).toHaveValue('Customer care');
});

test('a phone on its side gives a team the page too, and has room for its name in the tree', async ({
  page,
  signInAs,
}) => {
  const org = new OrgTreePage(page);
  await page.setViewportSize({ width: 844, height: 390 });
  await signInAs('it-admin');
  await org.open(UNITS.deepest);
  await expect(org.card('Ledger level 14')).toBeVisible();
  await org.back.click();
  const name = await org.row('Ledger level 14').getByText('Ledger level 14').boundingBox();
  expect(name?.width ?? 0).toBeGreaterThan(MIN_NAME_WIDTH_BESIDE);
  await expectNoHorizontalOverflow(page);
});

test('the way back is not under the bar when a unit opens', async ({ page, signInAs }) => {
  const org = new OrgTreePage(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await signInAs('it-admin');
  await org.open();
  await org.row('Support').click();
  await expect(org.card('Support')).toBeVisible();
  await expect(org.people.first()).toBeVisible();
  const bar = await page.getByRole('banner').boundingBox();
  const back = await org.back.boundingBox();
  expect(back?.y ?? 0).toBeGreaterThanOrEqual((bar?.y ?? 0) + (bar?.height ?? 0));
});
