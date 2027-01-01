import type { Page } from '@playwright/test';
import { expect, test } from '../../../fixtures/learner';
import { pickTheme } from '../../../helpers/learner-theme';
import { noMockApi } from '../../../helpers/mock-api';
import { LOOKS } from './looks';
import { takePicture } from './take-picture';

const YEAR = new Date().getUTCFullYear() + 1;

const eventOf = (uid: string, title: string, day: string): string[] => [
  ...['BEGIN:VEVENT', `UID:${uid}`, `SUMMARY:${title}`],
  ...[`DTSTART;VALUE=DATE:${YEAR}${day}`, 'LOCATION:Hall A', 'END:VEVENT'],
];
const EVENTS = [
  eventOf('holiday', 'Company holiday', '0304'),
  eventOf('safety', 'Safety week begins', '0315'),
  eventOf('hall', 'Town hall', '0405'),
];
const FILE = {
  name: 'company.ics',
  mimeType: 'text/calendar',
  buffer: Buffer.from(['BEGIN:VCALENDAR', ...EVENTS.flat(), 'END:VCALENDAR'].join('\r\n')),
};

test.skip(noMockApi, 'signs in through the mock API');

async function chooseFile(page: Page): Promise<void> {
  await page.goto('/admin/calendar');
  await page.getByRole('button', { name: 'Import a file', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await dialog.locator('input[type=file]').setInputFiles(FILE);
  const changes = dialog.getByRole('list', { name: 'What changes' });
  await expect(changes.getByRole('listitem')).toHaveCount(EVENTS.length);
}

async function importIt(page: Page): Promise<void> {
  await page.getByRole('dialog').getByRole('button', { name: 'Import', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  const events = page.getByRole('list', { name: 'Calendar' }).getByRole('listitem');
  await expect(events).toHaveCount(EVENTS.length);
}

test('pictures of an admin who imports company events', async ({ page, signInAs }) => {
  await signInAs('it-admin');
  await chooseFile(page);
  await takePicture(page, 'events-1-import');
  await importIt(page);
  await takePicture(page, 'events-2-list');
  await page.getByRole('button', { name: 'Add an event', exact: true }).click();
  await expect(page.getByRole('dialog').getByLabel('Title', { exact: true })).toBeVisible();
  await takePicture(page, 'events-3-form');
});

for (const { look, theme } of LOOKS) {
  test(`picture of company events for a learner in ${look}`, async ({
    page,
    request,
    signInAs,
  }) => {
    await pickTheme(request, await signInAs('it-admin'), theme);
    await chooseFile(page);
    await importIt(page);
    await signInAs('learner');
    await page.goto('/learner/calendar');
    await expect(page.getByRole('region', { name: `March ${YEAR}` })).toBeVisible();
    await takePicture(page, `events-4-learner-${look}`);
  });
}
