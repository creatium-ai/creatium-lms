import type { Page } from '@playwright/test';
import { expect, test } from '../../../fixtures/test';
import { expectNoA11yViolations } from '../../../helpers/a11y';
import { pickFile } from '../../../helpers/files';
import { expectNoHorizontalOverflow } from '../../../helpers/layout';
import { noMockApi } from '../../../helpers/mock-api';
import { HOME_HEADING } from '../../../pages/admin-shell-page';

test.skip(noMockApi, 'signs in through the mock API');

/** A picture made by the browser, larger than a screen, as a photo would be. */
async function photo(page: Page): Promise<Buffer> {
  const address = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 3000;
    canvas.height = 1800;
    const pen = canvas.getContext('2d');
    if (pen) {
      pen.fillStyle = '#ffffff';
      pen.fillRect(0, 0, 3000, 1800);
    }
    return canvas.toDataURL('image/png');
  });
  return Buffer.from(address.split(',')[1] ?? '', 'base64');
}

/** The start of a PNG, where its size is. A browser opens no more than this of one so large. */
function pngStart(width: number, height: number): Buffer {
  const start = Buffer.from('89504e470d0a1a0a0000000d494844520000000000000000', 'hex');
  start.writeUInt32BE(width, 16);
  start.writeUInt32BE(height, 20);
  return start;
}

/** The picture the learner's screens are drawn on, as the browser worked it out. */
const behind = (page: Page) =>
  page
    .locator('[data-menu]')
    .first()
    .evaluate((shell) => getComputedStyle(shell, '::before').backgroundImage);

const behindAdmin = (page: Page) =>
  page
    .locator('[data-ground]')
    .evaluate((shell) => getComputedStyle(shell, '::before').backgroundImage);

/** Without a course the page shows the picture itself, beside a welcome, and has paper behind it. */
const inWelcome = (page: Page) => page.locator('[data-shows-picture] section > div').first();

const OWN = /\/learner-api\/me\/background\?v=/;
const fileOf = (page: Page, picture: string) =>
  page.locator(`input[type=file][aria-label="Change ${picture}"]`);

test('an admin changes the picture learners see, then goes back', async ({ page, signInAs }) => {
  await signInAs('it-admin');
  await page.goto('/admin/brand');
  await expect(page.getByRole('heading', { level: 1, name: 'Brand' })).toBeVisible();

  await test.step('a file that is no picture is refused in words', async () => {
    const text = { name: 'notes.png', mimeType: 'image/png', buffer: Buffer.from('not a picture') };
    await pickFile(fileOf(page, 'Background'), text, page.getByText('This file could not be used'));
  });

  await test.step('a picture with more pixels than a browser can open is refused for that', async () => {
    const huge = { name: 'plan.png', mimeType: 'image/png', buffer: pngStart(30_000, 20_000) };
    await pickFile(
      fileOf(page, 'Background'),
      huge,
      page.getByText('This picture is too large to open here'),
    );
    await expectNoA11yViolations(page);
  });

  await test.step('a picture is shown in its row, then saved', async () => {
    const buffer = await photo(page);
    const file = { name: 'office.png', mimeType: 'image/png', buffer };
    await fileOf(page, 'Background').setInputFiles(file);
    await expect(page.locator('img[data-kind="background"]')).toHaveAttribute('src', /^data:/);
    await expectNoHorizontalOverflow(page);
    await page.getByRole('button', { name: 'Publish', exact: true }).click();
    await expect(page.getByText('Published. People see it')).toBeVisible();
    await expectNoA11yViolations(page);
  });

  await test.step('it is behind the admin pages, and they still read well', async () => {
    await page.goto('/admin');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    expect(await behindAdmin(page)).toMatch(OWN);
    await expectNoA11yViolations(page);
  });

  await test.step('it is beside the welcome of someone without a course', async () => {
    await page.goto('/courses');
    await expect(inWelcome(page)).toHaveCSS('background-image', OWN);
    expect(await behind(page)).not.toMatch(OWN);
    await expectNoA11yViolations(page);
  });

  await test.step('it is behind the screens of a learner, and they still read well', async () => {
    await signInAs('learner');
    await page.goto('/courses');
    await expect(page.getByRole('main').getByRole('listitem').first()).toBeVisible();
    expect(await behind(page)).toMatch(OWN);
    await expectNoA11yViolations(page);
  });

  await test.step('the standard picture comes back', async () => {
    await signInAs('it-admin');
    await page.goto('/admin/brand');
    await page.getByRole('button', { name: 'Change background picture' }).click();
    await page.getByRole('button', { name: /^Reset.*Background$/ }).click();
    await page.getByRole('button', { name: 'Publish', exact: true }).click();
    await expect(page.getByText('Published. People see it')).toBeVisible();
    await page.goto('/courses');
    await expect(inWelcome(page)).toHaveCSS('background-image', /home\.\S*webp/);
    await signInAs('learner');
    await page.goto('/courses');
    await expect(page.getByRole('main').getByRole('listitem').first()).toBeVisible();
    expect(await behind(page)).not.toMatch(OWN);
  });
});

test('the picture on admin home is changed right where it is', async ({ page, signInAs }) => {
  await signInAs('it-admin');
  await page.goto('/admin');
  await expect(page.getByRole('heading', { level: 1, name: HOME_HEADING })).toBeVisible();
  const buffer = await photo(page);
  const banner = page.locator('[data-home-banner]');
  await pickFile(
    page.locator('input[type=file][aria-label="Change picture"]'),
    { name: 'office.png', mimeType: 'image/png', buffer },
    page.locator('[data-home-banner][style*="/me/admin-home"]'),
  );
  await expect(banner).toHaveAttribute('style', /\/learner-api\/me\/admin-home\?v=/);
  await expectNoHorizontalOverflow(page);
  await expectNoA11yViolations(page);
  await page.reload();
  await expect(banner).toHaveAttribute('style', /\/learner-api\/me\/admin-home\?v=/);
});

test('a company’s own sign-in page has its own picture, and others keep the usual one', async ({
  page,
}) => {
  await page.goto('/north-school');
  const main = page.getByRole('main');
  await expect(main).toHaveAttribute(
    'style',
    /\/learner-api\/companies\/north-school\/sign-in\?v=/,
  );
  await expectNoA11yViolations(page);
  for (const path of ['/east-school', '/admin']) {
    await page.goto(path);
    await expect(main).toHaveAttribute('style', /\/entry\/team\.webp/);
  }
});

test('a manager cannot open the page', async ({ page, signInAs }) => {
  await signInAs('manager');
  await page.goto('/admin/brand');
  await expect(page.locator('input[type=file]')).toHaveCount(0);
});
