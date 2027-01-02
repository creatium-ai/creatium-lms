import type { Page } from '@playwright/test';
import { expect, test } from '../../../fixtures/learner';
import { expectInside } from '../../../helpers/inside';
import { noMockApi } from '../../../helpers/mock-api';
import { expectSound } from '../../../helpers/sound';

test.skip(noMockApi, 'signs in through the mock API');

const PLACE = '/admin/calendar';
const YEAR = new Date().getUTCFullYear() + 1;
// The first file is no calendar, and the server says so.
const REFUSED = [/^HTTP 400: \S+\/calendar\/import\/check\?/, /^console error: .* status of 400 /];
const NOTHING = /Nothing in this file is new/;

const eventOf = (uid: string, title: string, day: string): string[] => [
  ...['BEGIN:VEVENT', `UID:${uid}`, `SUMMARY:${title}`],
  ...[`DTSTART;VALUE=DATE:${YEAR}${day}`, 'LOCATION:Hall A', 'END:VEVENT'],
];
const fileOf = (...events: string[][]) => ({
  name: 'company.ics',
  mimeType: 'text/calendar',
  buffer: Buffer.from(['BEGIN:VCALENDAR', ...events.flat(), 'END:VCALENDAR'].join('\r\n')),
});
const HOLIDAY = eventOf('holiday', 'Company holiday', '0304');

const dialog = (page: Page) => page.getByRole('dialog');
const press = (page: Page, name: string) =>
  dialog(page).getByRole('button', { name, exact: true }).click();
const choose = (page: Page, file: ReturnType<typeof fileOf>) =>
  dialog(page).locator('input[type=file]').setInputFiles(file);
const events = (page: Page) => page.getByRole('list', { name: 'Calendar' });
const openImport = (page: Page) =>
  page.getByRole('button', { name: 'Import a file', exact: true }).click();

test('a calendar file is looked at, imported, and brings nothing twice', async ({
  pageExpecting,
  signInAs,
}) => {
  test.slow();
  const page = await pageExpecting(REFUSED);
  await signInAs('it-admin');
  await page.goto(PLACE);

  await test.step('a file that is no calendar is refused in plain words', async () => {
    await openImport(page);
    await expectSound(page);
    await choose(page, { ...fileOf(), buffer: Buffer.from('not a calendar') });
    await expect(dialog(page).getByRole('alert')).toContainText('This is not a calendar file');
  });

  await test.step('a good one is shown first, then imported', async () => {
    await choose(page, fileOf(HOLIDAY, eventOf('hall', 'Town hall', '0405')));
    const list = dialog(page).getByRole('list', { name: 'What changes' });
    await expect(list.getByRole('listitem')).toHaveCount(2);
    await expect(list).toContainText('Company holiday');
    await expectSound(page);
    // Three buttons, and the window is still no wider than a phone.
    const width = (await dialog(page).boundingBox())?.width;
    expect(width).toBeLessThanOrEqual(page.viewportSize()?.width ?? 0);
    for (const name of ['Cancel', 'Choose another file', 'Import']) {
      const button = dialog(page).getByRole('button', { name, exact: true });
      await expectInside(button, dialog(page));
    }
    await press(page, 'Import');
    await expect(dialog(page)).toHaveCount(0);
    await expect(events(page).getByRole('listitem')).toHaveCount(2);
  });

  await test.step('the same file again has nothing new', async () => {
    await openImport(page);
    await choose(page, fileOf(HOLIDAY, eventOf('hall', 'Town hall', '0405')));
    await expect(dialog(page).getByText(NOTHING)).toBeVisible();
    await expect(dialog(page).getByRole('button', { name: 'Import', exact: true })).toHaveCount(0);
  });

  await test.step('a moved event moves', async () => {
    await press(page, 'Choose another file');
    await choose(page, fileOf(HOLIDAY, eventOf('hall', 'Town hall', '0506')));
    await expect(dialog(page).getByRole('listitem')).toHaveCount(1);
    await press(page, 'Import');
    await expect(events(page)).toContainText('May 6');
    await expect(events(page).getByRole('listitem')).toHaveCount(2);
  });
});
