import { expect, test } from '../../../fixtures/learner';
import { expectNoA11yViolations } from '../../../helpers/a11y';
import { atEverySize } from '../../../helpers/every-size';
import { explain } from '../../../helpers/glossary-api';
import { pickTheme } from '../../../helpers/learner-theme';
import { noMockApi } from '../../../helpers/mock-api';
import { itemId, MODULE_COURSES } from '../../../mock-api/module-courses';
import { LearnerPage } from '../../../pages/learner-page';

test.skip(noMockApi, 'signs in through the mock API');

const TERMS = [
  {
    id: 'a47a47a4-0000-4000-8000-000000000002',
    term: 'Consent',
    meaning: 'A clear yes that can be taken back.',
  },
  {
    id: 'a47a47a4-0000-4000-8000-000000000003',
    term: 'Canopy',
    meaning: 'The roof that the leaves make.',
  },
];
const courseId = MODULE_COURSES.grown;

for (const theme of ['atlas', 'paper', 'studio'] as const) {
  test(`a learner reads the glossary and suggests a term in ${theme}`, async ({
    page,
    signInAs,
    request,
  }) => {
    const learner = new LearnerPage(page);
    await pickTheme(request, await signInAs('it-admin'), theme);
    const token = await signInAs('modules-learner');
    await explain(request, token, { courseId, terms: TERMS, suggestions: true });
    await learner.openCourse(courseId);
    await learner.button('Open glossary').click();
    const all = page.getByRole('dialog', { name: 'Glossary' });
    await expect(all.getByRole('term')).toHaveText(['Consent', 'Canopy']);
    await expectNoA11yViolations(page);

    await all.getByRole('button', { name: 'Suggest a term' }).click();
    const writing = page.getByRole('dialog', { name: 'Suggest a term' });
    await writing.getByRole('textbox', { name: 'Term' }).fill('Retention');
    await writing.getByRole('textbox', { name: 'What it means' }).fill('How long data is kept.');
    await expectNoA11yViolations(page);
    await writing.getByRole('button', { name: 'Send' }).click();
    await expect(all.getByText('Waiting for an author')).toBeVisible();
    await expect(all.getByText('Retention')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(all).toHaveCount(0);
  });

  test(`the glossary fits every size in ${theme}`, async ({
    page,
    signInAs,
    request,
    isMobile,
  }) => {
    test.skip(isMobile, 'sets its own sizes');
    test.setTimeout(240_000);
    const learner = new LearnerPage(page);
    await pickTheme(request, await signInAs('it-admin'), theme);
    const token = await signInAs('modules-learner');
    await explain(request, token, { courseId, terms: TERMS });
    await learner.openCourse(courseId);
    await atEverySize(page, () => expect(learner.button('Open glossary')).toBeVisible());
  });
}

test('a term in a page says what it means when it is pressed', async ({
  page,
  signInAs,
  request,
}) => {
  const token = await signInAs('book-learner');
  await explain(request, token, { courseId: MODULE_COURSES.book, terms: TERMS });
  const text = 'Stand under the canopy. A canopy keeps the rain off.';
  const doc = { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] };
  await page.route('**/launch*', async (route) => {
    const response = await route.fetch();
    await route.fulfill({ response, json: { ...(await response.json()), page: doc } });
  });
  await page.goto(`/courses/${MODULE_COURSES.book}/items/${itemId('book', 1)}`);
  const term = page.getByRole('button', { name: 'canopy' });
  await expect(term).toHaveCount(1);
  await term.click();
  await expect(page.getByRole('note')).toHaveText('(The roof that the leaves make.)');
  await expectNoA11yViolations(page);
  await term.click();
  await expect(page.getByRole('note')).toHaveCount(0);
});

test('a course without a glossary says nothing about it', async ({ page, signInAs }) => {
  const learner = new LearnerPage(page);
  await signInAs('modules-learner');
  await learner.openCourse(courseId);
  await expect(learner.main.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(learner.main.getByText('lossary')).toHaveCount(0);
});
