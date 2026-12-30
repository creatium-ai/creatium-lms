import { expect, test } from '../../../fixtures/learner';
import { expectNoHorizontalOverflow } from '../../../helpers/layout';
import { pickTheme } from '../../../helpers/learner-theme';
import { noMockApi } from '../../../helpers/mock-api';
import { MODULE_COURSES } from '../../../mock-api/module-courses';
import { LearnerPage } from '../../../pages/learner-page';

test.skip(noMockApi, 'signs in through the mock API');

const OTHERS = 'Your other courses';

test('the home has the other courses below the open one, and opens one', async ({
  page,
  request,
  signInAs,
}) => {
  await pickTheme(request, await signInAs('it-admin'), 'paper');
  const learner = new LearnerPage(page);
  await signInAs('modules-learner');
  await learner.open('/learner');
  const row = page.getByRole('list', { name: OTHERS });
  await expect(row.getByRole('listitem')).toHaveCount(3);
  await expect(row).not.toContainText('Sales onboarding');
  await expect(page.getByText('Not connected yet')).toHaveCount(0);
  await expectNoHorizontalOverflow(page);
  await row.getByRole('link', { name: 'Data privacy basics' }).click();
  await expect(learner.heading('Data privacy basics')).toBeVisible();
});

/** The space the page puts between the cards and the next heading, and never a row more. */
const LESS_THAN_A_ROW = 80;
const { grown, onSite, onboarding } = MODULE_COURSES;

for (const [cards, course] of [
  [1, grown],
  [2, onSite],
  [3, onboarding],
] as const) {
  test(`the other courses follow right below a course with ${cards} modules`, async ({
    page,
    request,
    signInAs,
  }) => {
    await pickTheme(request, await signInAs('it-admin'), 'paper');
    const learner = new LearnerPage(page);
    await signInAs('sample-learner');
    for (const width of [390, 820]) {
      await page.setViewportSize({ width, height: 844 });
      await learner.open(`/learner?course=${course}`);
      const modules = page.getByRole('list', { name: 'Modules' }).getByRole('listitem');
      await expect(modules).toHaveCount(cards);
      const card = (await modules.last().boundingBox())!;
      const heading = (await page.getByRole('heading', { name: OTHERS }).boundingBox())!;
      expect(heading.y - card.y - card.height, `${width} px`).toBeLessThan(LESS_THAN_A_ROW);
    }
  });
}
