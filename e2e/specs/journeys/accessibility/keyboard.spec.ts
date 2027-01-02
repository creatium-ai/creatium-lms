import { expect, test } from '../../../fixtures/learner';
import { enterOn, tabUntil } from '../../../helpers/keyboard';
import { noMockApi } from '../../../helpers/mock-api';
import { FRONT_PAGE_URL } from '../../../helpers/ports';
import { signInAsked } from '../../../helpers/sign-in-asked';
import { expectSound } from '../../../helpers/sound';
import { COURSE_IDS } from '../../../mock-api/courses';
import { COURSES } from '../../../mock-api/courses-data';
import { CoursesPage, REPORT_PATH } from '../../../pages/courses-page';
import { LearnerPage } from '../../../pages/learner-page';

// What the Accessibility guide promises: the main work, with the keyboard alone. Each control is
// found by the role and the name that a screen reader gets.
test.skip(noMockApi, 'signs in through the mock API');

const OFFERED = 'Handling price objections';
const EMAIL = 'ana@example.org';

test('sign-in starts with the keyboard alone', async ({ page }) => {
  await page.goto('/courses');
  await tabUntil(page, page.getByRole('textbox', { name: /email/i }));
  await page.keyboard.type(EMAIL);
  const { searchParams } = await signInAsked(page, () =>
    enterOn(page, page.getByRole('button', { name: 'Continue' })),
  );
  expect(searchParams.get('email')).toBe(EMAIL);
});

test('a learner enrolls in a course with the keyboard alone', async ({ page, signInAs }) => {
  const learner = new LearnerPage(page);
  await test.step('an admin offers it', async () => {
    await signInAs('admin');
    await page.goto(`/admin/courses/${COURSES.link}`);
    await page.getByRole('tab', { name: 'Details' }).click();
    await page.getByRole('switch', { name: 'Let people enroll themselves' }).click();
    await page.getByRole('button', { name: 'Save changes' }).click();
    await expect(page.getByText('Enrollment setting saved.')).toBeVisible();
  });
  await signInAs('new-learner');
  await learner.open();
  await enterOn(page, learner.button('Not enrolled'));
  await enterOn(page, learner.button(`Enroll in ${OFFERED}`));
  // The focus is on the course they now have, so Enter opens it.
  await expect(learner.courseLink(OFFERED)).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(learner.heading(OFFERED)).toBeVisible();
  await expect(learner.main).toBeFocused();
  await expectSound(page);
});

test('a lesson is opened and finished with the keyboard alone', async ({
  page,
  context,
  signInAs,
}) => {
  const learner = new LearnerPage(page);
  await signInAs('learner');
  await learner.openCourse(COURSE_IDS.conduct);
  await test.step('the first press of Tab can skip the menu', async () => {
    await page.keyboard.press('Tab');
    await expect(page.getByRole('link', { name: 'Skip to content' })).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(learner.main).toBeFocused();
  });
  const [tab] = await Promise.all([
    context.waitForEvent('page'),
    enterOn(page, learner.button(/^Open the page/)),
  ]);
  await tab.close();
  // It is a status, so a screen reader says it by itself.
  await expect(learner.completed).toBeVisible();
});

test('a report is saved with the keyboard alone', async ({ page, signInAs }) => {
  const courses = new CoursesPage(page);
  await signInAs('admin');
  await courses.open(REPORT_PATH);
  await enterOn(page, courses.button('Export'));
  const first = page.getByRole('menu', { name: 'Export' }).getByRole('menuitem').first();
  await expect(first).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(page.getByRole('menuitem', { name: 'All learners', exact: true })).toBeFocused();
  const saved = page.waitForEvent('download');
  await page.keyboard.press('Enter');
  expect((await saved).suggestedFilename()).toMatch(/^All learners.*\.csv$/);
});

test.describe('the front page', () => {
  test.use({ baseURL: FRONT_PAGE_URL });

  test('leads to the page that says what works', async ({ page }) => {
    await page.goto('/');
    const link = page.getByRole('link', { name: 'Accessibility', exact: true });
    // The picture beside it loads once it is near. Leaving earlier would cut that off.
    await link.scrollIntoViewIfNeeded();
    await page.waitForLoadState('networkidle');
    await link.click();
    await expect(page.getByRole('heading', { level: 1, name: 'Accessibility' })).toBeVisible();
    await expectSound(page);
  });
});
