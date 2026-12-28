import { expect, test } from '../../../fixtures/test';
import { atEverySize } from '../../../helpers/every-size';
import { noMockApi } from '../../../helpers/mock-api';
import { expectSound } from '../../../helpers/sound';
import { expectTouchTarget } from '../../../helpers/targets';
import { CLASS, COURSES } from '../../../mock-api/courses-data';
import { AdminShellPage } from '../../../pages/admin-shell-page';
import { CoursesPage, COURSES_PATH, OWN_PATH } from '../../../pages/courses-page';

const LONG = 240_000;
/** One learner, part of the way. */
const SALE = { id: COURSES.watched, title: 'Closing a sale' };
/** A crowd, of whom half completed it. */
const PRIVACY = { id: COURSES.crowded, title: 'Data privacy' };
const ONE = /Not visible to 1\slearner\b/;
const SOME = /Not visible to \d+ of \d+\slearners/;

test.skip(noMockApi, 'signs in through the mock API');

async function unpublish(courses: CoursesPage, id: string): Promise<void> {
  await courses.openCourse(id);
  await courses.openTab('Details');
  await courses.chooseCourseAction('Unpublish');
  await courses.confirm('Unpublish').click();
  await expect(courses.main.getByText(/^Unpublished\./)).toBeVisible();
}

test('a draft with learners says that they do not see it, until it is published', async ({
  page,
  signInAs,
  isMobile,
}) => {
  const courses = new CoursesPage(page);
  const home = new AdminShellPage(page).section('Your courses');
  await signInAs('admin');

  await test.step('on its own page, as soon as it is taken down', async () => {
    await unpublish(courses, PRIVACY.id);
    await expect(courses.main.getByText(SOME)).toBeVisible();
    await unpublish(courses, SALE.id);
    await expect(courses.main.getByText(ONE)).toBeVisible();
    await expectSound(page);
    if (isMobile) {
      await expectTouchTarget(courses.link('Publish'), 'publish');
    }
  });

  await test.step('on Home, in place of how far they are', async () => {
    await unpublish(courses, CLASS.id);
    await courses.open('/admin');
    const course = home.getByRole('link', { name: CLASS.title });
    await expect(course).toContainText(SOME);
    await expect(course).not.toContainText('done');
    await expectSound(page);
  });

  await test.step('in its list, as a card and as a row', async () => {
    await courses.open(`${OWN_PATH}?q=sale`);
    await expect(courses.course(SALE.title)).toContainText(ONE);
    await courses.open(`${OWN_PATH}?q=sale&view=list`);
    await expect(courses.main.getByText(ONE).filter({ visible: true })).toHaveCount(1);
    await expectSound(page);
  });

  await test.step('and no longer once it is published', async () => {
    await courses.openCourse(SALE.id);
    await courses.link('Publish').click();
    await expect(courses.heading('Review and publish')).toBeVisible();
    // The page is touched first: Publish may ignore a press that comes just as it opens.
    await courses.main.getByRole('heading', { name: 'Curriculum' }).click();
    await courses.button(/^Publish/).click();
    await expect(courses.heading('Your course is live')).toBeVisible();
    await courses.openCourse(SALE.id);
    await expect(courses.button('Copy link')).toBeVisible();
    await expect(courses.main.getByText(ONE)).toHaveCount(0);
  });
});

test('an author, who may not know how many learn it, sees a plain draft', async ({
  page,
  signInAs,
}) => {
  const courses = new CoursesPage(page);
  await signInAs('author');
  await unpublish(courses, SALE.id);
  await expect(courses.main.getByText(/Not visible/)).toHaveCount(0);
  await courses.open(`${OWN_PATH}?q=sale`);
  await expect(courses.course(SALE.title)).toContainText('Draft');
  await expect(courses.course(SALE.title)).not.toContainText('Not visible');
});

test('the hint fits at every size', async ({ page, signInAs, isMobile }) => {
  test.skip(isMobile, 'sets its own sizes');
  test.setTimeout(LONG);
  const courses = new CoursesPage(page);
  await signInAs('admin');
  await unpublish(courses, SALE.id);
  await unpublish(courses, PRIVACY.id);
  await unpublish(courses, CLASS.id);
  const places = [
    `${COURSES_PATH}/${PRIVACY.id}`,
    '/admin',
    `${OWN_PATH}?q=a&status=draft`,
    `${OWN_PATH}?q=a&status=draft&view=list`,
  ];
  for (const place of places) {
    await test.step(place, async () => {
      await courses.open(place);
      const hint = courses.main.getByText(SOME).filter({ visible: true });
      await atEverySize(page, () => expect(hint).toHaveCount(1));
    });
  }
});
