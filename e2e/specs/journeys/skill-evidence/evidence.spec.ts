import { expect, test } from '../../../fixtures/learner';
import { expectNoHorizontalOverflow } from '../../../helpers/layout';
import { COURSES, CROWD } from '../../../mock-api/courses-data';
import { seedPeople } from '../../../mock-api/people-data';
import { SKILL_IDS } from '../../../mock-api/profiles';
import { CoursesPage } from '../../../pages/courses-page';
import { LearnerPage } from '../../../pages/learner-page';

// The third of the crowd has finished the crowded course.
const FINISHER = seedPeople().slice(-CROWD)[2]?.id;

test('an author links a course to a skill, and it shows on the page of who finished it', async ({
  page,
  signInAs,
}) => {
  await signInAs('admin');
  const courses = new CoursesPage(page);
  await courses.openCourse(COURSES.crowded);
  await courses.openTab('Details');
  const card = page.getByRole('group', { name: 'Skills', exact: true });
  await card.getByRole('button', { name: /^Skills it supports/ }).click();
  await page.getByRole('option', { name: 'Negotiation' }).click();
  await card.getByRole('button', { name: 'Save changes' }).click();
  await expect(card.getByText('Skills saved.')).toBeVisible();
  await expectNoHorizontalOverflow(page);

  await page.reload();
  await courses.openTab('Details');
  await expect(card.getByRole('button', { name: 'Remove Negotiation' })).toBeVisible();

  await page.goto(`/admin/people/${FINISHER}`);
  const finished = page.getByRole('list', { name: 'Courses finished for skills' });
  await expect(finished.getByRole('listitem')).toHaveCount(1);
  await expect(finished).toContainText('Data privacy');
  await expect(finished).toContainText('Negotiation');
});

test('a learner sees the courses for a skill, and the level stays as it was', async ({
  page,
  signInAs,
}) => {
  const learner = new LearnerPage(page);
  await signInAs('learner');
  await learner.open(`/skills/${SKILL_IDS.forecasting}`);
  await expect(learner.main).toContainText('Level 3 of 5');
  const rows = learner.main.getByRole('list', { name: 'Courses' }).getByRole('listitem');
  await expect(rows).toHaveCount(2);
  await expect(rows.first()).toContainText('Welcome and induction');
  await expect(rows.first()).toContainText('Completed');
  await expect(rows.last()).toContainText('Fire safety basics');
  await expect(rows.last()).toContainText('In progress');
  await expectNoHorizontalOverflow(page);
  await rows.last().getByRole('link', { name: 'Continue Fire safety basics' }).click();
  await expect(learner.heading('Fire safety basics')).toBeVisible();
});
