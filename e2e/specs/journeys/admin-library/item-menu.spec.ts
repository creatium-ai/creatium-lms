import { expect, test } from '../../../fixtures/test';
import { controlLibrary } from '../../../helpers/library-api';
import { noMockApi } from '../../../helpers/mock-api';
import { EDGE_SIZES, SIZES } from '../../../helpers/sizes';
import { expectSound } from '../../../helpers/sound';
import { expectTouchTarget } from '../../../helpers/targets';
import { addWrittenItem } from '../../../helpers/written-page';
import { LibraryPage } from '../../../pages/library-page';

const PRICING = 'Our pricing page';
const PRICES = 'Prices for this year';

test.skip(noMockApi, 'signs in through the mock API');

test('an item is edited from its menu', async ({ page, signInAs, isMobile }) => {
  const library = new LibraryPage(page);
  await signInAs('author');
  await library.open();
  if (isMobile) {
    await expectTouchTarget(library.itemMenu(PRICING), 'item menu');
  }
  await library.itemMenu(PRICING).click();
  await expect(page.getByRole('menuitem')).toHaveText(['Edit', 'Archive']);
  await expectSound(page);
  await page.keyboard.press('Escape');

  await library.chooseAction(PRICING, 'Edit');
  const title = library.editDialog.getByRole('textbox', { name: 'Title' });
  const link = library.editDialog.getByRole('textbox', { name: 'Link' });
  await expect(link).toHaveValue('https://learn.example.org/4');
  await link.fill('prices');
  await library.editDialog.getByRole('button', { name: 'Save' }).click();
  await expect(link).toBeFocused();
  await expectSound(page);

  await link.fill('https://learn.example.org/prices');
  await title.fill(PRICES);
  await library.editDialog.getByRole('button', { name: 'Save' }).click();
  await expect(library.editDialog).toHaveCount(0);
  await expect(library.main.getByText(`${PRICES} is saved.`)).toBeInViewport();
  await expect(library.itemMenu(PRICES)).toBeFocused();
  await expect(library.itemMenu(PRICING)).toHaveCount(0);
  await library.chooseAction(PRICES, 'Edit');
  await expect(link).toHaveValue('https://learn.example.org/prices');
});

test('the keyboard stays in the list when a new title takes an item out of the search', async ({
  page,
  signInAs,
}) => {
  const library = new LibraryPage(page);
  await signInAs('admin');
  await library.open('/admin/courses/library?q=pricing');
  await library.itemMenu(PRICING).press('Enter');
  await page.getByRole('menuitem', { name: 'Edit', exact: true }).press('Enter');
  await library.editDialog.getByRole('textbox', { name: 'Title' }).fill(PRICES);
  await library.editDialog.getByRole('button', { name: 'Save' }).press('Enter');
  await expect(library.main.getByText(`${PRICES} is saved.`)).toBeInViewport();
  await expect(library.itemMenu(PRICING)).toHaveCount(0);
  await expect(library.main.getByRole('region', { name: 'Library items' })).toBeFocused();
  await expectSound(page);
});

test('the keyboard stays in the list when a written page gets a title the search does not find', async ({
  page,
  request,
  signInAs,
}) => {
  const library = new LibraryPage(page);
  const written = 'Pricing in brief';
  await addWrittenItem(page, request, { token: await signInAs('admin'), title: written });
  await library.open('/admin/courses/library?q=pricing');
  await library.itemMenu(written).press('Enter');
  await page.getByRole('menuitem', { name: 'Edit', exact: true }).press('Enter');
  const writer = page.getByRole('dialog', { name: 'Write a page' });
  await writer.getByRole('textbox', { name: 'Title' }).fill(PRICES);
  await writer.getByRole('button', { name: 'Done' }).press('Enter');
  await expect(writer).toHaveCount(0);
  await expect(library.itemMenu(written)).toHaveCount(0);
  await expect(library.itemMenu(PRICING)).toBeVisible();
  await expect(library.main.getByRole('region', { name: 'Library items' })).toBeFocused();
  await expectSound(page);
});

test('an item is archived after a question, found again and restored', async ({
  page,
  signInAs,
}) => {
  const library = new LibraryPage(page);
  await signInAs('admin');
  await library.open();
  await library.chooseAction(PRICING, 'Archive');
  await expect(library.question).toContainText(`Archive ${PRICING}?`);
  await expect(library.question).toContainText('Courses that already have it keep their copy.');
  await expectSound(page);
  await library.question.getByRole('button', { name: 'Archive' }).click();
  await expect(library.main.getByText(`${PRICING} is archived.`)).toBeInViewport();
  await expect(library.itemMenu(PRICING)).toHaveCount(0);
  await expect(library.main.getByRole('region', { name: 'Library items' })).toBeFocused();
  await expectSound(page);

  await library.show('Archived');
  await expect(page).toHaveURL(/\?archived=1$/);
  await expect(library.cards).toHaveText([new RegExp(PRICING)]);
  await expectSound(page);
  await library.chooseAction(PRICING, 'Restore');
  await expect(library.main.getByText(`${PRICING} is back in the library.`)).toBeInViewport();
  await expect(library.main.getByText('Nothing is archived')).toBeVisible();
  await expectSound(page);
  await library.main.getByRole('link', { name: 'Back to the library' }).click();
  await expect(library.itemMenu(PRICING)).toBeVisible();
});

test('an item that could not be archived stays, and says why', async ({
  page,
  signInAs,
  request,
}) => {
  const library = new LibraryPage(page);
  const token = await signInAs('admin');
  await library.open();
  await controlLibrary(request, token, { op: 'fail', on: true });
  await library.chooseAction(PRICING, 'Archive');
  await library.question.getByRole('button', { name: 'Archive' }).click();
  await expect(library.main.getByRole('alert')).toContainText('Something went wrong on our side');
  await expect(library.itemMenu(PRICING)).toBeVisible();
  await expectSound(page);
});

test('an uploaded video opens as before and has no menu', async ({ page, signInAs }) => {
  const library = new LibraryPage(page);
  await signInAs('admin');
  await library.open('/admin/courses/library?q=warehouse');
  await expect(library.cards.getByRole('link')).toHaveCount(1);
  await expect(library.itemMenu('Warehouse safety')).toHaveCount(0);
});

test('the menu and its dialogs fit every size', async ({ page, signInAs, isMobile }) => {
  test.skip(isMobile, 'sets its own sizes');
  test.slow();
  const library = new LibraryPage(page);
  await signInAs('admin');
  for (const { name, width, height } of [...SIZES, ...EDGE_SIZES]) {
    await test.step(name, async () => {
      await page.setViewportSize({ width, height });
      await library.open();
      await library.chooseAction(PRICING, 'Edit');
      await expect(library.editDialog.getByRole('button', { name: 'Save' })).toBeInViewport();
      await expectSound(page);
      await page.keyboard.press('Escape');
      await library.chooseAction(PRICING, 'Archive');
      await expect(library.question.getByRole('button', { name: 'Archive' })).toBeInViewport();
      await expectSound(page);
    });
  }
});
