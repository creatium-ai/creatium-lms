import { expect, test } from '../../../fixtures/test';
import { noMockApi } from '../../../helpers/mock-api';
import { expectNoSharedTaps, expectTouchTarget } from '../../../helpers/targets';
import { CoursesPage } from '../../../pages/courses-page';

test.skip(noMockApi, 'signs in through the mock API');
test.skip(({ isMobile }) => !isMobile, 'a mouse needs no more room');

test('each step of a new course is big enough for a thumb', async ({ page, signInAs }) => {
  const courses = new CoursesPage(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await signInAs('admin');
  await courses.open();
  await courses.button('New course').click();
  const steps = page.getByRole('navigation', { name: 'Steps' }).getByRole('button');
  await expect(steps).toHaveCount(3);
  for (const step of await steps.all()) {
    await expectTouchTarget(step, `step ${await step.innerText()}`);
  }
  await expectNoSharedTaps(steps);
  await expect(courses.button('Next: add content')).toBeInViewport({ ratio: 1 });
});
