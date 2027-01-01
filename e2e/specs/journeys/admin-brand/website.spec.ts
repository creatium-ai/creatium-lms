import { expectAbort } from '../../../fixtures/page-problems';
import { expect, test } from '../../../fixtures/test';
import { logoPreview, publishBrand } from '../../../helpers/brand';
import { noMockApi, pendingReads } from '../../../helpers/mock-api';
import { BrandPage } from '../../../pages/brand-page';

test.skip(noMockApi, 'uses the mock website reader');

test('Get my brand cancels an old address and drafts a logo and color to undo or publish', async ({
  page,
  request: api,
  signInAs,
}) => {
  const brand = new BrandPage(page);
  const token = await signInAs('it-admin');
  const reads = () => pendingReads(api, token);
  await brand.open();
  const address = page.getByRole('textbox', { name: 'Company website' });
  const search = page.getByRole('button', { name: 'Get my brand' });
  const logo = logoPreview(page);
  const original = await logo.getAttribute('src');
  const paths = ['**/admin-api/website-brand', '**/admin-api/website-pictures'];
  await address.fill('slow.example');
  const started = paths.map((path) => page.waitForRequest(path));
  await search.click();
  const requests = await Promise.all(started);
  await expect.poll(reads).toBe(2);
  requests.forEach(expectAbort);
  const stopped = requests.map((request) =>
    page.waitForEvent('requestfailed', (failed) => failed === request),
  );
  await address.fill('hillpath.example');
  for (const request of await Promise.all(stopped)) {
    expect(request.failure()?.errorText).toBe('net::ERR_ABORTED');
  }
  await expect.poll(reads).toBe(0);
  await expect(brand.publish).toHaveCount(0);

  const draft = async () => {
    await search.click();
    await expect(page.getByText('Logo and colors added')).toBeVisible();
    await expect(brand.state).toHaveText('2 changes are not live yet: Logo, Color');
    await expect(page.getByRole('radio', { name: 'From your website' })).toBeChecked();
    await expect(logo).toHaveAttribute('src', /^data:image/);
  };
  await draft();
  await brand.undo.click();
  await expect(brand.state).toHaveText('');
  await expect(logo).toHaveAttribute('src', original ?? '');
  await expect(page.getByRole('radio', { name: 'Teal' })).toBeChecked();

  await address.fill('hillpath.example');
  await draft();
  await publishBrand(page);
  await expect(logo).toHaveAttribute('src', /learner-api\/me\/logo/);
  await logo.evaluate((image: HTMLImageElement) => image.decode());
  await page.reload();
  await expect(brand.publish).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Main color, #B84B21' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Second color, #145A67' })).toBeVisible();
  await expect(logo).toHaveAttribute('src', /learner-api\/me\/logo/);
});
