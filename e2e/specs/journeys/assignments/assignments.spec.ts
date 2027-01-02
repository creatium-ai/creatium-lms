import { expect, test } from '../../../fixtures/learner';
import { expectNoA11yViolations } from '../../../helpers/a11y';
import { handInFor } from '../../../helpers/hand-ins-api';
import { expectNoHorizontalOverflow } from '../../../helpers/layout';
import { pickTheme } from '../../../helpers/learner-theme';
import { change } from '../../../helpers/learning';
import { noMockApi } from '../../../helpers/mock-api';
import { expectTouchTarget } from '../../../helpers/targets';
import { CLOUD_FILES } from '../../../mock-api/cloud-files';
import { COURSES } from '../../../mock-api/courses-data';
import { DIVIDED as D } from '../../../mock-api/modules-data';
import { itemId, MODULE_COURSES } from '../../../mock-api/module-courses';
import { MOCK_API_PORT } from '../../../mock-api/personas';
import { CoursesPage, REPORT_PATH } from '../../../pages/courses-page';
import { LearnerPage } from '../../../pages/learner-page';
import { ModulesPage } from '../../../pages/modules-page';

test.skip(noMockApi, 'signs in through the mock API');

const LESSON = `/courses/${MODULE_COURSES.assignment}/items/${itemId('assignment', 1)}`;

test('an author adds an assignment to a module', async ({ page, signInAs }) => {
  const modules = new ModulesPage(page);
  const { courses } = modules;
  await signInAs('author');
  await modules.open(COURSES.divided);
  await courses.startItem(D.practice, 'Assignment');
  await expect(courses.dialog).toHaveAccessibleName('Add an assignment');
  await courses.dialogButton('Add assignment').click();
  await expect(courses.dialog.getByText('Give a title of up to 200 characters.')).toBeVisible();

  await courses.dialogField('Title').fill('Plan a talk');
  await courses.dialogField('Instructions').fill('Plan a talk of ten minutes.');
  await courses.dialog.getByRole('checkbox', { name: 'A link' }).check();
  await courses.dialog.getByRole('switch', { name: 'Learners can add files' }).check();
  await expectNoA11yViolations(page);
  await courses.dialogButton('Add assignment').click();
  await expect(courses.dialog.getByRole('status').getByText(/Plan a talk/)).toBeVisible();
});

for (const theme of ['atlas', 'paper', 'studio'] as const) {
  test(`a learner hands in, changes it and is accepted, in ${theme}`, async ({
    page,
    signInAs,
    request,
  }) => {
    const learner = new LearnerPage(page);
    await pickTheme(request, await signInAs('it-admin'), theme);
    const token = await signInAs('assignment-learner');
    const lesson = itemId('assignment', 1);
    await learner.open(LESSON);
    await expect(learner.main.getByText('Plan a talk of ten minutes.')).toBeVisible();
    await expectNoHorizontalOverflow(page);
    await expectNoA11yViolations(page);

    const answer = learner.main.getByRole('textbox', { name: 'Your answer' });
    await answer.fill('I start with a story.');
    await page.reload();
    await expect(answer).toHaveValue('I start with a story.');
    await learner.button('Hand in').click();
    await expect(learner.main.getByRole('heading', { name: /^Waiting for review/ })).toBeFocused();
    await expect(learner.button('Hand in')).toHaveCount(0);

    const comment = 'Say how it ends.';
    await change(request, token, { action: 'review-hand-in', itemId: lesson, comment });
    await learner.open(LESSON);
    await expect(learner.main.getByText(comment)).toBeVisible();
    await learner.main.getByRole('radio', { name: 'Link' }).click();
    await learner.main
      .getByRole('textbox', { name: 'Link to your work' })
      .fill('https://example.org/my-talk');
    await learner.button('Hand in again').click();
    await expect(learner.main.getByText('Waiting for review')).toBeVisible();
    await learner.main.getByText('Earlier versions').click();
    await expect(learner.main.getByText('I start with a story.')).toBeVisible();

    await change(request, token, { action: 'review-hand-in', itemId: lesson });
    await learner.open(LESSON);
    await expect(learner.main.getByRole('heading', { name: /^Accepted/ })).toBeVisible();
    await expect(learner.main.getByRole('textbox')).toHaveCount(0);
  });
}

// A file that is not what its name says is refused.
const NO_PDF = [/^HTTP 415: \S+\/hand-in-files\//, /^console error: .* status of 415 /];

test('a learner hands in a file beside the answer', async ({ pageExpecting, signInAs }) => {
  const page = await pageExpecting(NO_PDF);
  const learner = new LearnerPage(page);
  await signInAs('assignment-learner');
  await learner.open(LESSON);
  const picker = learner.main.locator('input[type=file]');
  const mimeType = 'application/pdf';
  await picker.setInputFiles({ name: 'trick.pdf', mimeType, buffer: Buffer.from('<script>') });
  await expect(learner.main.getByText(/^Choose a PDF, Word/)).toBeVisible();

  const buffer = Buffer.from('%PDF-1.7\n%%EOF');
  await picker.setInputFiles([
    { name: 'Notes.pdf', mimeType, buffer },
    { name: 'My talk.pdf', mimeType, buffer },
  ]);
  await expect(learner.main.getByRole('link', { name: 'My talk.pdf' })).toBeVisible();
  await learner.button('Remove Notes.pdf').click();
  await expect(learner.main.getByRole('link', { name: 'Notes.pdf' })).toHaveCount(0);
  await expectNoHorizontalOverflow(page);
  await expectNoA11yViolations(page);

  await learner.main.getByRole('textbox', { name: 'Your answer' }).fill('It is in the file.');
  await learner.button('Hand in').click();
  await expect(learner.main.getByRole('heading', { name: /^Waiting for review/ })).toBeFocused();
  const file = learner.main.getByRole('link', { name: 'My talk.pdf' });
  const answer = await page.request.get((await file.getAttribute('href')) ?? '');
  expect(answer.headers()['content-type']).toBe(mimeType);
  await expect(learner.main.getByRole('button', { name: 'Add a file' })).toHaveCount(0);
});

for (const theme of ['atlas', 'studio'] as const) {
  test(`a learner hands in files of Google Drive and OneDrive, in ${theme}`, async ({
    page,
    request,
    signInAs,
    isMobile,
  }) => {
    const learner = new LearnerPage(page);
    await pickTheme(request, await signInAs('it-admin'), theme);
    const token = await signInAs('assignment-learner');
    await learner.open(LESSON);
    await expect(learner.button('Add a file')).toBeVisible();
    await expect(learner.button('From OneDrive')).toHaveCount(0);
    const control = `http://localhost:${MOCK_API_PORT}/__cloud-files/control`;
    await request.post(control, { params: { token } });
    await page.reload();
    await expect(learner.button('From OneDrive')).toBeVisible();
    await expectNoHorizontalOverflow(page);
    if (isMobile) {
      await expectTouchTarget(learner.button('From Google Drive'), 'From Google Drive');
    }

    await learner.button('From Google Drive').click();
    const { picked, listed } = CLOUD_FILES;
    await expect(learner.main.getByRole('link', { name: picked.name })).toBeVisible();

    await learner.button('From OneDrive').click();
    await expect(learner.main.getByRole('button', { name: /Every call/ })).toBeDisabled();
    await expectNoHorizontalOverflow(page);
    await expectNoA11yViolations(page);
    await learner.main.getByRole('button', { name: /^Calls/ }).click();
    await learner.main.getByRole('button', { name: /Call plan/ }).click();
    await expect(learner.main.getByRole('link', { name: listed.name })).toBeVisible();

    await learner.main.getByRole('textbox', { name: 'Your answer' }).fill('Both are here.');
    await learner.button('Hand in').click();
    await expect(learner.main.getByRole('heading', { name: /^Waiting for review/ })).toBeFocused();
    await expect(learner.main.getByRole('link', { name: picked.name })).toBeVisible();
    await expect(learner.main.getByRole('link', { name: listed.name })).toBeVisible();
  });
}

test('a learner hands in, reviews the work of somebody else, and is told what they wait for', async ({
  page,
  signInAs,
}) => {
  const learner = new LearnerPage(page);
  await signInAs('assignment-learner');
  await learner.open(`/courses/${MODULE_COURSES.peers}/items/${itemId('peers', 1)}`);
  await expect(
    learner.main.getByText(/Other learners review this without your name/),
  ).toBeVisible();
  await learner.main.getByRole('textbox', { name: 'Your answer' }).fill('Dear Sam, well done.');
  await learner.button('Hand in').click();

  await learner.button('Review a work').click();
  await expect(learner.main.getByText('Review 1 of 1')).toBeVisible();
  await expectNoHorizontalOverflow(page);
  await expectNoA11yViolations(page);
  await learner.button('Send review').click();
  await expect(learner.main.getByText('Write a few words.')).toBeVisible();
  await learner.main.getByRole('textbox', { name: 'What is good?' }).fill('It is warm.');
  await learner.main.getByRole('radio', { name: '4' }).click();
  await learner.button('Send review').click();
  await expect(learner.main.getByText(/Your work has 0 of 1 review\./)).toBeVisible();
  await expect(learner.button('Review a work')).toHaveCount(0);
});

test('an author lets other learners review an assignment', async ({ page, signInAs }) => {
  const modules = new ModulesPage(page);
  const { courses } = modules;
  await signInAs('author');
  await modules.open(COURSES.divided);
  await courses.startItem(D.practice, 'Assignment');
  await courses.dialogField('Title').fill('A short note');
  await courses.dialogField('Instructions').fill('Write a note to a colleague.');
  await courses.dialog.getByRole('radio', { name: 'Other learners' }).click();
  await courses.dialogButton('Add assignment').click();
  await expect(courses.dialog.getByText('Write this question.').first()).toBeVisible();
  await courses.dialog.getByRole('textbox', { name: 'Question 1' }).fill('What is good?');
  await courses.dialog.getByRole('textbox', { name: 'Question 2' }).fill('How clear is it?');
  await expectNoA11yViolations(page);
  await courses.dialogButton('Add assignment').click();
  await expect(courses.dialog.getByRole('status').getByText(/A short note/)).toBeVisible();
});

test('a trainer opens the work of a learner and accepts it', async ({
  page,
  signInAs,
  request,
}) => {
  const courses = new CoursesPage(page);
  const token = await signInAs('admin');
  await handInFor(request, token, COURSES.divided);
  await courses.open(`${REPORT_PATH}/${COURSES.divided}`);
  await courses.main.getByRole('button', { name: /^Ada Lindqvist/ }).click();
  await expect(courses.dialog.getByText('I start with a question.')).toBeVisible();

  await courses.dialogButton('Ask for changes').click();
  await expect(courses.dialog.getByText('Say what to change.')).toBeVisible();
  await expectNoA11yViolations(page);
  await courses.dialogField('Score, 0 to 100').fill('90');
  await courses.dialogButton('Accept').click();
  await expect(courses.main.getByText('The work of Ada Lindqvist is accepted.')).toBeVisible();
  await expect(courses.main.getByText('Nothing waits for a review.')).toBeVisible();
});
