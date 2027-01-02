// The browser says its time zone as soon as a learner page opens: the day on a certificate needs it.
import { expect, test } from '../../../fixtures/learner';
import { LearnerPage } from '../../../pages/learner-page';

for (const [timezoneId, said] of [
  // Chrome still has the old name of this one.
  ['Asia/Kolkata', /^Asia\/(Kolkata|Calcutta)$/],
  ['America/New_York', /^America\/New_York$/],
] as const) {
  test.describe(timezoneId, () => {
    test.use({ timezoneId });

    test('is said once, and kept', async ({ page, signInAs }) => {
      const learner = new LearnerPage(page);
      const asked: unknown[] = [];
      page.on('request', (request) => {
        if (request.url().includes('/learner-api/me/time-zone')) {
          asked.push(request.postDataJSON());
        }
      });
      await signInAs('modules-learner');
      const answer = page.waitForResponse(/\/learner-api\/me\/time-zone/);
      await learner.open('/courses');
      expect((await answer).status()).toBe(200);
      await learner.main.getByRole('link').first().click();
      await expect(page).not.toHaveURL(/\/courses$/);
      expect(asked).toEqual([{ timeZone: expect.stringMatching(said) }]);
    });
  });
}
