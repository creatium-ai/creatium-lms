import { expect, test } from '../../../fixtures/learner';
import { expectNoA11yViolations } from '../../../helpers/a11y';
import { pickTheme } from '../../../helpers/learner-theme';
import { change } from '../../../helpers/learning';
import { COURSE_IDS } from '../../../mock-api/courses';
import { MODULE_COURSES } from '../../../mock-api/module-courses';
import { LearnerPage } from '../../../pages/learner-page';

const PASSED = '2026-01-08T23:59:59.000Z';
const LATER = '2099-01-08T23:59:59.000Z';
const DUE = 'Due January 8';
const OVERDUE = `${DUE} · Overdue`;

test('a course says on its own page when it is due, and that the day has passed', async ({
  page,
  request,
  signInAs,
}) => {
  const learner = new LearnerPage(page);
  const token = await signInAs('modules-learner');
  for (const [name, courseId] of [
    ['a course of lessons', MODULE_COURSES.onboarding],
    ['a course of one lesson', MODULE_COURSES.single],
  ] as const) {
    await test.step(name, async () => {
      await change(request, token, { action: 'set-due', courseId, dueAt: LATER });
      await learner.openCourse(courseId);
      await expect(learner.main).toContainText(DUE);
      await expect(learner.main).not.toContainText('Overdue');

      await change(request, token, { action: 'set-due', courseId, dueAt: PASSED });
      await learner.openCourse(courseId);
      await expect(learner.main).toContainText(OVERDUE);
      await expectNoA11yViolations(page);
    });
  }
});

test('a course that was never divided says so too', async ({ page, signInAs }) => {
  const learner = new LearnerPage(page);
  await signInAs('learner');
  await learner.openCourse(COURSE_IDS.lifting);
  await expect(learner.main).toContainText(/Due \w+ \d+ · Overdue/);
});

test('a course says the day of the learning path that holds it', async ({ page, signInAs }) => {
  const learner = new LearnerPage(page);
  await signInAs('modules-path-learner');
  for (const [name, courseId] of [
    ['a course of lessons', MODULE_COURSES.onSite],
    ['a course of one lesson', MODULE_COURSES.single],
  ] as const) {
    await test.step(name, async () => {
      await learner.openCourse(courseId);
      await expect(learner.main).toContainText(/Due \w+ \d+ · Overdue/);
    });
  }
  await test.step('a course that was never divided', async () => {
    await signInAs('path-learner');
    await learner.openCourse(COURSE_IDS.fire);
    await expect(learner.main).toContainText(/Due \w+ \d+/);
    await expect(learner.main).not.toContainText('Overdue');
  });
  await test.step('a finished course of the same path says none', async () => {
    await learner.openCourse(COURSE_IDS.induction);
    await expect(learner.main).toContainText('Course completed');
    await expect(learner.main).not.toContainText(/Due \w+ \d+/);
  });
});

for (const timezoneId of ['Asia/Kolkata', 'Pacific/Kiritimati', 'Pacific/Pago_Pago']) {
  test.describe(`in ${timezoneId}`, () => {
    test.use({ timezoneId });

    test('the cards of Atlas give the day the course itself gives', async ({
      page,
      request,
      signInAs,
    }) => {
      const learner = new LearnerPage(page);
      await pickTheme(request, await signInAs('it-admin'), 'atlas');
      const token = await signInAs('modules-learner');
      const courseId = MODULE_COURSES.single;
      await change(request, token, { action: 'set-due', courseId, dueAt: LATER });
      for (const path of ['/learner', '/courses']) {
        await learner.open(path);
        const card = learner.main.getByRole('listitem').filter({ hasText: 'Your first day' });
        await expect(card).toContainText('Jan 8, 2099');
      }
    });
  });
}
