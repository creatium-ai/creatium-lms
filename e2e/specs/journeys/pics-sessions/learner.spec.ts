import { expect, test } from '../../../fixtures/learner';
import { pickTheme } from '../../../helpers/learner-theme';
import { change } from '../../../helpers/learning';
import { noMockApi } from '../../../helpers/mock-api';
import { itemId, MODULE_COURSES } from '../../../mock-api/module-courses';
import { LearnerPage } from '../../../pages/learner-page';
import { takePicture } from './take-picture';

const LOOKS = [
  { look: 'atlas', theme: 'atlas' },
  { look: 'room', theme: 'studio' },
] as const;
const LESSON = itemId('session', 1);
const PATH = `/courses/${MODULE_COURSES.session}/items/${LESSON}`;

test.skip(noMockApi, 'signs in through the mock API');

for (const { look, theme } of LOOKS) {
  test.describe(look, () => {
    test.beforeEach(async ({ request, signInAs }) => {
      await pickTheme(request, await signInAs('it-admin'), theme);
    });

    test('a picture of the dates to choose from', async ({ page, signInAs }) => {
      const learner = new LearnerPage(page);
      await signInAs('session-learner');
      await learner.open(PATH);
      await expect(learner.main.getByText('8 places left')).toBeVisible();
      await takePicture(page, `classroom-1-dates-to-choose-${look}`);
    });

    test('a picture of a place and a waitlist', async ({ page, signInAs }) => {
      const learner = new LearnerPage(page);
      await signInAs('session-learner');
      await learner.open(PATH);
      await learner.button('Sign up').first().click();
      const place = learner.main.getByText('You are signed up');
      await expect(place).toBeVisible();
      await learner.button('Join the waitlist').click();
      await expect(learner.main.getByText('You are on the waitlist')).toBeVisible();
      await takePicture(page, `classroom-2-signed-up-and-waiting-${look}`, place);
    });

    test('a picture of the way into the meeting room', async ({ page, request, signInAs }) => {
      const learner = new LearnerPage(page);
      const token = await signInAs('session-learner');
      await learner.open(PATH);
      await expect(learner.main.getByText('8 places left')).toBeVisible();
      await change(request, token, { action: 'open-room', itemId: LESSON });
      await learner.open(PATH);
      const join = learner.button('Join online');
      await expect(join).toBeVisible();
      await takePicture(page, `online-4-learner-joins-${look}`, join);
    });
  });
}
