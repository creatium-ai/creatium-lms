import { expect, test } from '../../../fixtures/learner';
import { explain } from '../../../helpers/glossary-api';
import { pickTheme } from '../../../helpers/learner-theme';
import { noMockApi } from '../../../helpers/mock-api';
import { COURSE_IDS } from '../../../mock-api/courses';
import { itemId, MODULE_COURSES } from '../../../mock-api/module-courses';
import { LearnerPage } from '../../../pages/learner-page';
import { PackagePage } from '../../../pages/package-page';
import { takePicture } from './take-picture';

const LESSON = `/courses/${MODULE_COURSES.questions}/items/${itemId('questions', 1)}`;
const TERMS = [
  {
    id: 'a47a47a4-0000-4000-8000-000000000002',
    term: 'Consent',
    meaning: 'A clear yes that can be taken back.',
  },
  {
    id: 'a47a47a4-0000-4000-8000-000000000003',
    term: 'Personal data',
    meaning: 'Anything that says who somebody is.',
  },
];

test.skip(noMockApi, 'signs in through the mock API');

test.beforeEach(async ({ request, signInAs }) => {
  await pickTheme(request, await signInAs('it-admin'), 'studio');
});

test('pictures of the glossary in room', async ({ page, signInAs, request }) => {
  const learner = new LearnerPage(page);
  const courseId = MODULE_COURSES.grown;
  const token = await signInAs('modules-learner');
  await explain(request, token, { courseId, terms: TERMS, suggestions: true });
  await learner.openCourse(courseId);
  const open = learner.button('Open glossary');
  await expect(open).toBeVisible();
  await takePicture(page, 'glossary-1-under-a-course-room', open);

  await open.click();
  const all = page.getByRole('dialog', { name: 'Glossary' });
  await all.getByRole('button', { name: 'Suggest a term' }).click();
  const writing = page.getByRole('dialog', { name: 'Suggest a term' });
  await writing.getByRole('textbox', { name: 'Term' }).fill('Retention');
  await writing.getByRole('textbox', { name: 'What it means' }).fill('How long data is kept.');
  await takePicture(page, 'glossary-3-suggest-room');
});

test('pictures of chosen answers in room', async ({ page, signInAs }) => {
  const learner = new LearnerPage(page);
  const { main } = learner;
  await signInAs('question-learner');
  await learner.open(LESSON);
  await learner.button('Start').click();
  const first = main.getByRole('radio', { name: 'Ask what they compare it with' });
  await first.click();
  await expect(first).toBeChecked();
  await takePicture(page, 'questions-3-asked-room', first);

  await learner.button('Answer').click();
  await learner.button('Next question').click();
  const one = main.getByRole('checkbox', { name: 'Repeat it in your own words' });
  await one.click();
  await expect(one).toBeChecked();
  await takePicture(page, 'questions-3b-several-room', one);
});

test('pictures of a content package in room', async ({ page, signInAs }) => {
  const learner = new PackagePage(page);
  const menu = learner.main.getByRole('navigation', { name: 'Pages' });
  const heading = (name: string) => learner.lesson.getByRole('heading', { name });
  await signInAs('package-learner');
  await learner.openCourse(COURSE_IDS.siteRules);
  await learner.button('Start the course').click();
  await expect(heading('Bring your badge')).toBeVisible();
  await takePicture(page, 'ims-5-first-page-room', menu);

  await menu.getByRole('button', { name: 'Where to park' }).click();
  await expect(heading('Park behind the hall')).toBeVisible();
  await takePicture(page, 'ims-6-other-page-room', menu);
});
