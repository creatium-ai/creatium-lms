import { expect, test } from '../../../fixtures/learner';
import { pickTheme } from '../../../helpers/learner-theme';
import { noMockApi } from '../../../helpers/mock-api';
import { MODULE_COURSES } from '../../../mock-api/module-courses';
import { LearnerPage } from '../../../pages/learner-page';

test.skip(noMockApi, 'signs in through the mock API');

const { grown, onSite, onboarding } = MODULE_COURSES;

for (const [cards, course] of [
  [1, grown],
  [2, onSite],
  [3, onboarding],
] as const) {
  test(`the light home keeps no empty row below ${cards} module cards`, async ({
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
      const list = page.getByRole('list', { name: 'Modules' });
      const modules = list.getByRole('listitem');
      await expect(modules).toHaveCount(cards);
      const all = (await list.boundingBox())!;
      const last = (await modules.last().boundingBox())!;
      const empty = all.y + all.height - last.y - last.height;
      expect(empty, `${width} px`).toBeLessThan(2);
    }
  });
}
