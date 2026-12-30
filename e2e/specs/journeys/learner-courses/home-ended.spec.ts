import { expect, test } from '../../../fixtures/learner';
import { atEverySize } from '../../../helpers/every-size';
import { pickTheme } from '../../../helpers/learner-theme';
import { change } from '../../../helpers/learning';
import { noMockApi } from '../../../helpers/mock-api';
import { COURSE_IDS } from '../../../mock-api/courses';
import { LearnerPage } from '../../../pages/learner-page';

const endsAt = '2026-01-14T23:59:59.000Z';
const ENDED = 'Your access ended on Jan 14, 2026';
/** All the courses of this person, and both are completed. */
const FINISHED = [COURSE_IDS.induction, COURSE_IDS.conduct];

test.skip(noMockApi, 'signs in through the mock API');

for (const look of ['atlas', 'studio'] as const) {
  test(`${look}: a completed course whose access ended says so on the home`, async ({
    page,
    request,
    signInAs,
  }) => {
    const learner = new LearnerPage(page);
    await pickTheme(request, await signInAs('admin'), look);
    const token = await signInAs('finished-learner');
    for (const courseId of FINISHED) {
      await change(request, token, { action: 'set-end', courseId, endsAt });
    }
    await learner.open('/learner');
    const cards = learner.main.getByRole('list', { name: 'Your courses' }).getByRole('listitem');
    await atEverySize(page, async () => {
      await expect(cards.filter({ hasText: ENDED })).toHaveCount(FINISHED.length);
      if (look === 'atlas') {
        const numbers = learner.main.locator('dl[aria-label="Summary"] > div');
        await expect(numbers.filter({ hasText: 'Completed' })).toHaveText('Completed2');
      }
    });
    await expect(learner.main).not.toContainText('will show up here');
    await cards.first().getByRole('link').first().click();
    await expect(learner.main).toContainText(ENDED);
  });
}
