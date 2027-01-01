import { expect, test } from '../../../fixtures/learner';
import { pickTheme } from '../../../helpers/learner-theme';
import { noMockApi } from '../../../helpers/mock-api';
import { COURSES } from '../../../mock-api/courses-data';
import { CoursesPage } from '../../../pages/courses-page';
import { LearnerPage } from '../../../pages/learner-page';
import { join, LOOKS, offer, offerWithCode, setRules, TITLE } from './prepare';
import { takePicture } from './take-picture';

const ASK = { askFirst: true, places: null };
const ONE_PLACE = { askFirst: false, places: 1 };

test.skip(noMockApi, 'signs in through the mock API');

test('pictures of asking first, for an admin', async ({ page, request, signInAs }) => {
  const admin = { request, token: await signInAs('it-admin') };
  await offer(admin);
  await setRules(admin, { askFirst: true, places: 12 });
  await join({ request, token: await signInAs('new-learner') });
  await join({ request, token: await signInAs('video-learner') });
  await signInAs('it-admin');
  const courses = new CoursesPage(page);
  await courses.openCourse(COURSES.link);
  await courses.openTab('Details');
  const card = page.getByRole('group', { name: 'How people join' });
  await expect(card.getByRole('radio', { name: 'Ask first' })).toBeChecked();
  await takePicture(page, 'requests-1-ask-first-setting', card);

  await courses.openTab('People');
  const requests = page.getByRole('region', { name: 'Requests (2)' });
  await expect(requests).toContainText('Sam Osei');
  await takePicture(page, 'requests-2-to-answer', requests);
});

test('a picture of the waitlist, for an admin', async ({ page, request, signInAs }) => {
  const admin = { request, token: await signInAs('it-admin') };
  await offer(admin);
  await setRules(admin, ONE_PLACE);
  await join({ request, token: await signInAs('new-learner') });
  await join({ request, token: await signInAs('video-learner') });
  await signInAs('it-admin');
  const courses = new CoursesPage(page);
  await courses.openCourse(COURSES.link);
  await courses.openTab('People');
  const waitlist = page.getByRole('region', { name: 'Waitlist (1)' });
  await expect(waitlist).toContainText('Noor Haddad');
  await takePicture(page, 'waitlist-1-for-the-admin', waitlist);
});

test('a picture of the code of a course', async ({ page, request, signInAs }) => {
  await offerWithCode({ request, token: await signInAs('it-admin') });
  const courses = new CoursesPage(page);
  await courses.openCourse(COURSES.link);
  await courses.openTab('Details');
  const card = page.getByRole('group', { name: 'Enrollment' });
  await expect(card.getByText(/^[2-9A-Z]{4} [2-9A-Z]{4}$/)).toBeVisible();
  await takePicture(page, 'join-code-1-setting', card);
});

for (const { look, theme } of LOOKS) {
  test.describe(look, () => {
    test.beforeEach(async ({ request, signInAs }) => {
      await pickTheme(request, await signInAs('it-admin'), theme);
    });

    test('pictures of asking for a course', async ({ page, request, signInAs }) => {
      const admin = { request, token: await signInAs('it-admin') };
      await offer(admin);
      await offer(admin, COURSES.crowded);
      await setRules(admin, ASK);
      await signInAs('new-learner');
      const learner = new LearnerPage(page);
      await learner.open();
      const row = learner.row(TITLE);
      const ask = row.getByRole('button', { name: `Ask to join ${TITLE}` });
      await expect(ask).toBeVisible();
      await takePicture(page, `requests-3-ask-to-join-${look}`, row);
      await ask.click();
      await expect(row.getByRole('button')).toHaveText('Requested');
      await takePicture(page, `requests-4-requested-${look}`, row);
    });

    test('a picture of waiting for a place', async ({ page, request, signInAs }) => {
      const admin = { request, token: await signInAs('it-admin') };
      await offer(admin);
      await offer(admin, COURSES.crowded);
      await setRules(admin, ONE_PLACE);
      await join({ request, token: await signInAs('video-learner') });
      await signInAs('new-learner');
      const learner = new LearnerPage(page);
      await learner.open();
      const row = learner.row(TITLE);
      await row.getByRole('button', { name: `Join the waitlist for ${TITLE}` }).click();
      await expect(row.getByRole('button')).toHaveText('On the waitlist');
      await takePicture(page, `waitlist-2-for-the-learner-${look}`, row);
    });

    test('pictures of joining with a code', async ({ page, request, signInAs }) => {
      const admin = { request, token: await signInAs('it-admin') };
      const code = await offerWithCode(admin);
      await setRules(admin, ASK);
      await signInAs('new-learner');
      await page.goto('/courses');
      await page.getByRole('button', { name: 'I have a code' }).click();
      const field = page.getByLabel('Code', { exact: true });
      await field.fill(code);
      await takePicture(page, `join-code-2-enter-the-code-${look}`);
      await page.getByRole('button', { name: 'Join', exact: true }).click();
      await expect(page.getByRole('dialog', { name: 'Request sent' })).toBeVisible();
      await takePicture(page, `join-code-3-request-sent-${look}`);
    });
  });
}
