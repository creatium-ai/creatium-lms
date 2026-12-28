// The preview at every size, and in each look that a company can give its learners.
import { expect, test } from '../../../fixtures/learner';
import { changeElsewhere } from '../../../helpers/courses-api';
import { atEverySize } from '../../../helpers/every-size';
import { expectNoHorizontalOverflow } from '../../../helpers/layout';
import { pickTheme } from '../../../helpers/learner-theme';
import { noMockApi } from '../../../helpers/mock-api';
import { expectTouchTarget } from '../../../helpers/targets';
import { COURSES } from '../../../mock-api/courses-data';
import { DIVIDED, LAB_ID } from '../../../mock-api/modules-data';
import { LearnerModulesPage } from '../../../pages/learner-modules-page';

const PREVIEW = `/courses/${COURSES.divided}/preview`;
const LOCKED = `${PREVIEW}/items/${LAB_ID}`;
const NOTHING_SAVED = 'Preview. Nothing is saved.';

test.skip(noMockApi, 'signs in through the mock API');

for (const look of ['studio', 'paper', 'atlas'] as const) {
  test(`${look}: the course, and a lesson that waits for another`, async ({
    page,
    request,
    signInAs,
    isMobile,
  }) => {
    test.slow();
    const learner = new LearnerModulesPage(page);
    await pickTheme(request, await signInAs('it-admin'), look);
    const token = await signInAs('author');
    await changeElsewhere(request, token, COURSES.divided, { inOrder: true });
    const note = learner.main.getByText(NOTHING_SAVED);
    const anyway = learner.button('Open it anyway');

    await learner.open(PREVIEW);
    await atEverySize(page, () => expect(note).toBeVisible());
    await learner.open(LOCKED);
    await atEverySize(page, async () => {
      await expect(note).toBeVisible();
      await expect(anyway).toBeVisible();
    });

    await page.setViewportSize({ width: 360, height: 800 });
    await expectNoHorizontalOverflow(page);
    if (isMobile) {
      await expectTouchTarget(anyway, 'Open it anyway');
      await expectTouchTarget(learner.link('Back to the course'), 'Back to the course');
      await expectTouchTarget(learner.link(`Go to ${DIVIDED.welcome}`), 'Go to the open lesson');
    }
  });
}
