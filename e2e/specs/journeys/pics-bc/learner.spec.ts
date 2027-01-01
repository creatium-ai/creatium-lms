import { expect, test } from '../../../fixtures/learner';
import { pickTheme } from '../../../helpers/learner-theme';
import { change } from '../../../helpers/learning';
import { noMockApi } from '../../../helpers/mock-api';
import { itemId, MODULE_COURSES } from '../../../mock-api/module-courses';
import { LearnerPage } from '../../../pages/learner-page';
import { takePicture } from './take-picture';

/** The name of a look in the file of a picture, and its theme. */
const LOOKS = [
  { look: 'atlas', theme: 'atlas' },
  { look: 'room', theme: 'studio' },
] as const;

const lessonOf = (course: 'assignment' | 'peers' | 'poll') =>
  `/courses/${MODULE_COURSES[course]}/items/${itemId(course, 1)}`;
const TALK = { name: 'My talk.pdf', mimeType: 'application/pdf' };

test.skip(noMockApi, 'signs in through the mock API');

for (const { look, theme } of LOOKS) {
  test(`pictures of work that is handed in and waits in ${look}`, async ({
    page,
    request,
    signInAs,
  }) => {
    const learner = new LearnerPage(page);
    const { main } = learner;
    await pickTheme(request, await signInAs('it-admin'), theme);
    await signInAs('assignment-learner');
    await learner.open(lessonOf('assignment'));
    const answer = main.getByRole('textbox', { name: 'Your answer' });
    await expect(answer).toBeVisible();
    const buffer = Buffer.from('%PDF-1.7\n%%EOF');
    await main.locator('input[type=file]').setInputFiles({ ...TALK, buffer });
    await expect(main.getByRole('link', { name: TALK.name })).toBeVisible();
    await answer.fill('I start with a story, and I end with one thing to try. My slides are here.');
    await takePicture(page, `work-1-hand-in-${look}`, answer);

    await learner.button('Hand in').click();
    const waiting = main.getByRole('heading', { name: /^Waiting for review/ });
    await expect(waiting).toBeFocused();
    await takePicture(page, `work-2-waiting-${look}`, waiting);
  });

  test(`pictures of a review that is given and one that comes back in ${look}`, async ({
    page,
    request,
    signInAs,
  }) => {
    const learner = new LearnerPage(page);
    const { main } = learner;
    await pickTheme(request, await signInAs('it-admin'), theme);
    const token = await signInAs('assignment-learner');
    await learner.open(lessonOf('peers'));
    await main.getByRole('textbox', { name: 'Your answer' }).fill('Dear Sam, well done today.');
    await learner.button('Hand in').click();
    await learner.button('Review a work').click();
    const good = main.getByRole('textbox', { name: 'What is good?' });
    await good.fill('It is warm, and it says thank you first.');
    await main.getByRole('radio', { name: '4' }).click();
    await takePicture(page, `reviews-1-giving-${look}`, good);
    await learner.button('Send review').click();
    await expect(main.getByText(/Your work has 0 of 1 review\./)).toBeVisible();

    await change(request, token, {
      action: 'receive-review',
      itemId: itemId('peers', 1),
      answers: [
        { question: 'What is good?', words: 'It is short, and it sounds like you mean it.' },
        { question: 'How clear is it?', points: 5 },
      ],
    });
    await learner.open(lessonOf('peers'));
    const received = main.getByText('From another learner');
    await expect(received).toBeVisible();
    await expect(main.getByText('5 of 5')).toBeVisible();
    await takePicture(page, `reviews-2-returned-${look}`, received);
  });

  test(`pictures of a poll before and after the answer in ${look}`, async ({
    page,
    request,
    signInAs,
  }) => {
    const learner = new LearnerPage(page);
    const { main } = learner;
    await pickTheme(request, await signInAs('it-admin'), theme);
    await signInAs('poll-learner');
    await learner.open(lessonOf('poll'));
    const mine = main.getByRole('radio', { name: 'A checklist' });
    await mine.click();
    await takePicture(page, `poll-1-before-${look}`, mine);

    await learner.button('Send answer').click();
    const answered = main.getByText(/^3 people answered/);
    await expect(answered).toBeVisible();
    await takePicture(page, `poll-2-after-${look}`, answered);
  });

  test(`picture of the grades of a learner in ${look}`, async ({ page, request, signInAs }) => {
    const learner = new LearnerPage(page);
    await pickTheme(request, await signInAs('it-admin'), theme);
    await signInAs('modules-learner');
    await learner.openCourse(MODULE_COURSES.grown);
    const grades = learner.main.getByRole('region', { name: 'Grades' });
    await expect(grades.getByText('90% so far')).toBeVisible();
    await takePicture(page, `grades-4-learner-${look}`, grades);
  });
}
