import type { AddQuestionBody } from '@open-lms/contracts';
import type { APIRequestContext } from '@playwright/test';
import { expect, test } from '../../../fixtures/learner';
import { pickTheme } from '../../../helpers/learner-theme';
import { noMockApi } from '../../../helpers/mock-api';
import { COURSES } from '../../../mock-api/courses-data';
import { itemId, MODULE_COURSES } from '../../../mock-api/module-courses';
import { DIVIDED as D } from '../../../mock-api/modules-data';
import { MOCK_API_PORT } from '../../../mock-api/personas';
import { LearnerPage } from '../../../pages/learner-page';
import { ModulesPage } from '../../../pages/modules-page';
import { takePicture } from './take-picture';

const LESSON = `/courses/${MODULE_COURSES.questions}/items/${itemId('questions', 1)}`;
const LOOKS = [
  { look: 'atlas', theme: 'atlas' },
  { look: 'room', theme: 'studio' },
] as const;
const MORE: readonly Partial<AddQuestionBody>[] = [
  {
    kind: 'text',
    text: 'What do we call a call to somebody who does not expect it?',
    accepted: ['Cold call'],
    category: 'Sales',
  },
  {
    kind: 'multiple',
    text: 'How do you show that you listen?',
    options: [
      { text: 'Repeat it in your own words', right: true },
      { text: 'Let them finish', right: true },
      { text: 'Look at your phone', right: false },
    ],
    category: 'Sales',
  },
];

/** Writes two more questions into the bank of whoever has this token. */
async function fillBank(request: APIRequestContext, token: string): Promise<void> {
  for (const data of MORE) {
    const added = await request.post(`http://localhost:${MOCK_API_PORT}/questions`, {
      headers: { authorization: `Bearer ${token}` },
      data,
    });
    expect(added.ok()).toBe(true);
  }
}

test.skip(noMockApi, 'signs in through the mock API');

test('a picture of the question bank', async ({ page, signInAs, request }) => {
  await fillBank(request, await signInAs('author'));
  await page.goto('/admin/courses/library/questions');
  const rows = page.getByRole('region', { name: 'Questions' }).getByRole('listitem');
  await expect(rows).toHaveCount(4);
  await takePicture(page, 'questions-1-bank');
});

test('a picture of a lesson of questions as its author sets it', async ({
  page,
  signInAs,
  request,
}) => {
  const modules = new ModulesPage(page);
  const { courses } = modules;
  const { dialog } = courses;
  await fillBank(request, await signInAs('author'));
  await modules.open(COURSES.divided);
  await courses.startItem(D.practice, 'Questions');
  await courses.dialogField('Title').fill('Check what you know');
  await dialog.getByRole('radio', { name: 'Take some of a category at random' }).click();
  await dialog.getByRole('button', { name: /^Category/ }).click();
  await page.getByRole('option', { name: 'Sales' }).click();
  await expect(dialog.getByText('3 questions in it now.')).toBeVisible();
  await courses.dialogField('How many').fill('2');
  await expect(page.getByRole('option')).toHaveCount(0);
  await takePicture(page, 'questions-2-author', courses.dialogField('How many'));
});

for (const { look, theme } of LOOKS) {
  test(`pictures of answering questions in ${look}`, async ({ page, signInAs, request }) => {
    const learner = new LearnerPage(page);
    const { main } = learner;
    await pickTheme(request, await signInAs('it-admin'), theme);
    await signInAs('question-learner');
    await learner.open(LESSON);
    await learner.button('Start').click();
    const first = main.getByRole('radio', { name: 'Ask what they compare it with' });
    await first.click();
    await expect(first).toBeChecked();
    await takePicture(page, `questions-3-asked-${look}`, first);

    await learner.button('Answer').click();
    const why = main.getByText('You cannot answer a price before');
    await expect(why).toBeVisible();
    await takePicture(page, `questions-4-answered-${look}`, why);

    await learner.button('Next question').click();
    await main.getByRole('checkbox', { name: 'Repeat it in your own words' }).click();
    await main.getByRole('checkbox', { name: 'Let them finish' }).click();
    await learner.button('Answer').click();
    await learner.button('Next question').click();
    await main.getByRole('textbox', { name: 'Your answer' }).fill('Something else');
    await learner.button('Answer').click();
    await learner.button('See result').click();
    const passed = main.getByText('You passed');
    await expect(passed).toBeVisible();
    await expect(main.getByText('2 of 3 right, 66%.')).toBeVisible();
    await takePicture(page, `questions-5-result-${look}`, passed);
  });
}
