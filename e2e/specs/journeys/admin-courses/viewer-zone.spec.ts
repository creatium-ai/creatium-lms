import { expect, test } from '../../../fixtures/test';
import { noMockApi } from '../../../helpers/mock-api';
import { expectSound } from '../../../helpers/sound';
import { CoursesPage, COURSES_PATH } from '../../../pages/courses-page';

test.skip(noMockApi, 'signs in through the mock API');

// A short date leaves out the year while it is this one.
const YEAR = new Date().getFullYear() === 2026 ? '' : ' 2026';
// The API says 2 November 2026, 10:00 UTC, which is another day in both.
const ZONES = {
  'Pacific/Kiritimati': { where: 'far east of UTC', changed: `3 Nov${YEAR}` },
  'Pacific/Pago_Pago': { where: 'far west of UTC', changed: `1 Nov${YEAR}` },
};

const todayIn = (timeZone: string): string =>
  new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone,
  }).format(new Date());

for (const [timezoneId, { where, changed }] of Object.entries(ZONES)) {
  test.describe(where, () => {
    test.use({ timezoneId });

    test('an author reads when a course changed by their own calendar', async ({
      page,
      signInAs,
      isMobile,
    }) => {
      test.skip(isMobile, 'a phone does not show it');
      const courses = new CoursesPage(page);
      await signInAs('author');
      await courses.open(`${COURSES_PATH}?view=list`);
      await expect(
        courses.main.getByRole('cell', { name: changed, exact: true }).first(),
      ).toBeVisible();
      await expectSound(page);
    });

    test('so does an admin who changes the key of the AI provider', async ({ page, signInAs }) => {
      const main = page.getByRole('main');
      await signInAs('it-admin');
      await page.goto('/admin/settings/ai');
      await page.waitForFunction(() => document.cookie.includes('lms_shell_layout='));
      await main.getByLabel('API key', { exact: true }).fill('test-key-0001');
      const before = todayIn(timezoneId);
      await main.getByRole('button', { name: 'Save' }).click();
      const said = main.getByText(/^Changed/);
      await expect(said).toBeVisible();
      // Midnight can pass between the two.
      const days = [before, todayIn(timezoneId)].join('|');
      await expect(said).toHaveText(new RegExp(`^Changed (${days}) by `));
      await expectSound(page);
    });
  });
}
