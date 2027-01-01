import { expect, test } from '../../../fixtures/learner';
import { explain } from '../../../helpers/glossary-api';
import { pickTheme } from '../../../helpers/learner-theme';
import { noMockApi } from '../../../helpers/mock-api';
import { COURSES } from '../../../mock-api/courses-data';
import { MODULE_COURSES } from '../../../mock-api/module-courses';
import { CoursesPage } from '../../../pages/courses-page';
import { LearnerPage } from '../../../pages/learner-page';
import { LOOKS } from './looks';
import { takePicture } from './take-picture';

const id = (last: number): string => `a47a47a4-0000-4000-8000-00000000000${last}`;
const SUGGESTED = { id: id(1), term: 'Retention', meaning: 'How long data is kept.' };
const TERMS = [
  { id: id(2), term: 'Consent', meaning: 'A clear yes that can be taken back.' },
  { id: id(3), term: 'Personal data', meaning: 'Anything that says who somebody is.' },
];

test.skip(noMockApi, 'signs in through the mock API');

for (const { look, theme } of LOOKS) {
  test(`pictures of a learner who suggests a term in ${look}`, async ({
    page,
    signInAs,
    request,
  }) => {
    const learner = new LearnerPage(page);
    const courseId = MODULE_COURSES.grown;
    await pickTheme(request, await signInAs('it-admin'), theme);
    const token = await signInAs('modules-learner');
    await explain(request, token, { courseId, terms: TERMS, suggestions: true });
    await learner.openCourse(courseId);
    const open = learner.button('Open glossary');
    await expect(open).toBeVisible();
    await takePicture(page, `glossary-1-under-a-course-${look}`, open);

    await open.click();
    const all = page.getByRole('dialog', { name: 'Glossary' });
    await expect(all.getByRole('term')).toHaveText(['Consent', 'Personal data']);
    await takePicture(page, `glossary-2-terms-${look}`);

    await all.getByRole('button', { name: 'Suggest a term' }).click();
    const writing = page.getByRole('dialog', { name: 'Suggest a term' });
    await writing.getByRole('textbox', { name: 'Term' }).fill(SUGGESTED.term);
    await writing.getByRole('textbox', { name: 'What it means' }).fill(SUGGESTED.meaning);
    await takePicture(page, `glossary-3-suggest-${look}`);

    await writing.getByRole('button', { name: 'Send' }).click();
    const waits = all.getByText('Waiting for an author');
    await expect(waits).toBeVisible();
    await takePicture(page, `glossary-4-waiting-${look}`, waits);
  });
}

test('pictures of an author who decides on a term', async ({ page, signInAs, request }) => {
  const courses = new CoursesPage(page);
  const token = await signInAs('author');
  const glossary = { terms: TERMS, suggestions: true, waiting: [SUGGESTED] };
  await explain(request, token, { courseId: COURSES.link, ...glossary });
  await courses.openCourse(COURSES.link);
  await courses.openTab('Details');
  const card = courses.main.getByRole('group', { name: 'Glossary' });
  const review = card.getByRole('button', { name: 'Review Retention' });
  await expect(review).toBeVisible();
  await takePicture(page, 'glossary-5-author-suggestion', review);

  await review.click();
  const deciding = page.getByRole('dialog', { name: 'Suggested term' });
  await expect(deciding.getByRole('button', { name: 'Accept' })).toBeVisible();
  await takePicture(page, 'glossary-6-author-decides');

  await deciding.getByRole('button', { name: 'Accept' }).click();
  await expect(deciding).toHaveCount(0);
  const edit = card.getByRole('button', { name: 'Edit Retention' });
  await expect(edit).toBeVisible();
  await takePicture(page, 'glossary-7-author-accepted', edit);
});
