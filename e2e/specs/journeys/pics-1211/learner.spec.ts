import { openSampleHome } from '../../../look-previews/sample-home';
import { expect, test } from '../../../fixtures/test';
import { noMockApi } from '../../../helpers/mock-api';
import { itemId, MODULE_COURSES } from '../../../mock-api/module-courses';
import { choose, CHOICES, drawLessonPicture, hasPictureBehind } from './choices';
import { LOOKS } from './looks';
import { takePicture } from './take-picture';

const COURSE = `/courses/${MODULE_COURSES.onboarding}`;
const LESSON = `${COURSE}/items/${itemId('onboarding', 3)}`;

test.skip(noMockApi, 'signs in through the mock API');

for (const { look, theme } of LOOKS) {
  for (const { name, layout } of CHOICES) {
    test(`pictures of the learner pages in ${look}, ${name}`, async ({
      page,
      request,
      signInAs,
    }) => {
      test.slow();
      const main = page.getByRole('main');
      const hasPicture = layout.ground === 'picture';
      await drawLessonPicture(page);
      await choose(request, await signInAs('it-admin'), layout);
      await openSampleHome({ page, request, signInAs, theme });
      expect(await hasPictureBehind(page)).toBe(hasPicture);
      await takePicture(page, `look-1-home-${look}-${name}`);

      await page.goto(COURSE);
      const title = page.getByText('Sales onboarding').filter({ visible: true }).first();
      await expect(title).toBeVisible();
      expect(await hasPictureBehind(page)).toBe(hasPicture);
      await takePicture(page, `look-2-course-${look}-${name}`);

      await page.goto(LESSON);
      await expect(main.getByText(/^When somebody says the price/)).toBeVisible();
      expect(await hasPictureBehind(page)).toBe(hasPicture);
      await takePicture(page, `look-3-lesson-${look}-${name}`);
      await takePicture(page, `look-4-lesson-table-${look}-${name}`, main.getByRole('table'));
      const caption = main.getByText('Sit beside them, not across.');
      await takePicture(page, `look-5-lesson-picture-${look}-${name}`, caption);
      const notes = main.getByText('It shows that you listened.').last();
      await takePicture(page, `look-6-lesson-end-${look}-${name}`, notes);
    });
  }
}
