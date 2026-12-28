import type { Page } from '@playwright/test';
import { expect, test } from '../../../fixtures/test';
import { saveCoachPictureElsewhere } from '../../../helpers/ai-coach-api';
import { atEverySize } from '../../../helpers/every-size';
import { pickFile } from '../../../helpers/files';
import { noMockApi } from '../../../helpers/mock-api';
import { AdminShellPage } from '../../../pages/admin-shell-page';

test.skip(noMockApi, 'signs in through the mock API');

/** The smallest picture a browser draws, in two colors. */
const png = (data: string) => ({ contentType: 'image/png' as const, data });
const RED = png(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==',
);
const BLACK = png(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
);
const OURS = Buffer.from(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 90 90" width="90" height="90">' +
    '<circle cx="45" cy="45" r="40" fill="#1d7a86"/></svg>',
);

const coachPage = (page: Page) => {
  const main = page.getByRole('main');
  const button = (name: string) => main.getByRole('button', { name, exact: true });
  return {
    portrait: main.getByRole('img', { name: 'Coach', exact: true }),
    save: button('Save'),
    remove: button('Remove'),
    told: main.getByRole('alert').getByText('The picture was changed after you opened this page'),
    saved: main.getByText('Saved. Learners see it'),
    thereNow: main.getByRole('group', { name: 'The picture there now' }),
    leaveIt: button('Leave it as it is'),
    useMine: button('Use mine anyway'),
    removeAnyway: button('Remove it anyway'),
    choose: () =>
      pickFile(
        main.locator('input[type=file]'),
        { name: 'ada.svg', mimeType: 'image/svg+xml', buffer: OURS },
        main.locator('img[src^="data:"]'),
      ),
  };
};

test.describe('the picture of the AI coach, changed by two admins', () => {
  test('is replaced only by who saw the new one', async ({ page, request, signInAs }) => {
    const token = await signInAs('it-admin');
    const coach = coachPage(page);
    await new AdminShellPage(page).openShell('/admin/settings/ai-coach');
    await coach.choose();
    await saveCoachPictureElsewhere(request, token, RED);
    await coach.save.click();
    await expect(coach.told).toBeVisible();
    await expect(coach.portrait).toHaveAttribute('src', /^data:/);
    const theirs = coach.thereNow.locator('img');
    await expect(theirs).toHaveJSProperty('naturalWidth', 1);

    await coach.useMine.click();
    await expect(coach.saved).toBeVisible();
    await expect(coach.thereNow).toHaveCount(0);
    await page.reload();
    await expect(coach.portrait).not.toHaveJSProperty('naturalWidth', 1);
  });

  test('is not removed by a page that showed another', async ({ page, request, signInAs }) => {
    const token = await signInAs('it-admin');
    await saveCoachPictureElsewhere(request, token, RED);
    const coach = coachPage(page);
    await new AdminShellPage(page).openShell('/admin/settings/ai-coach');
    const seen = await coach.portrait.getAttribute('src');
    await coach.remove.click();
    await saveCoachPictureElsewhere(request, token, BLACK);
    await coach.save.click();
    await expect(coach.told).toBeVisible();
    await coach.leaveIt.click();
    await expect(coach.told).toHaveCount(0);
    await expect(coach.portrait).not.toHaveAttribute('src', seen ?? '');
    await expect(coach.save).toBeDisabled();

    await coach.remove.click();
    await saveCoachPictureElsewhere(request, token, RED);
    await coach.save.click();
    await coach.removeAnyway.click();
    await expect(coach.saved).toBeVisible();
    await page.reload();
    await expect(coach.save).toBeVisible();
    await expect(coach.portrait).toHaveCount(0);
  });

  test('is asked about at every size', async ({ page, request, signInAs }) => {
    test.slow();
    const token = await signInAs('it-admin');
    const coach = coachPage(page);
    await new AdminShellPage(page).openShell('/admin/settings/ai-coach');
    await coach.choose();
    await saveCoachPictureElsewhere(request, token, RED);
    await coach.save.click();
    await expect(coach.told).toBeVisible();
    await atEverySize(page, () => expect(coach.useMine).toBeVisible());
  });
});
