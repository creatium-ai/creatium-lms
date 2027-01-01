import { expect, test } from '../../../fixtures/learner';
import { noMockApi } from '../../../helpers/mock-api';
import { COURSES } from '../../../mock-api/courses-data';
import { DIVIDED as D } from '../../../mock-api/modules-data';
import { CoursesPage, REPORT_PATH } from '../../../pages/courses-page';
import { ModulesPage } from '../../../pages/modules-page';
import { takePicture } from './take-picture';

test.skip(noMockApi, 'signs in through the mock API');

test('pictures of an author who adds assignments and a poll', async ({ page, signInAs }) => {
  const modules = new ModulesPage(page);
  const { courses } = modules;
  const write = (name: string, words: string) => courses.dialogField(name).fill(words);
  await signInAs('author');

  await test.step('an assignment with files', async () => {
    await modules.open(COURSES.divided);
    await courses.startItem(D.practice, 'Assignment');
    await write('Title', 'Plan a talk');
    await write('Instructions', 'Plan a talk of ten minutes. Say how it starts and how it ends.');
    await courses.dialog.getByRole('checkbox', { name: 'A link' }).check();
    const files = courses.dialog.getByRole('switch', { name: 'Learners can add files' });
    await files.check();
    await takePicture(page, 'author-1-files', files);
  });

  await test.step('an assignment that learners review', async () => {
    await write('Title', 'A short note');
    await write('Instructions', 'Write a note to a colleague.');
    await courses.dialog.getByRole('radio', { name: 'Other learners' }).click();
    await write('Question 1', 'What is good?');
    await write('Question 2', 'How clear is it?');
    await takePicture(page, 'author-2-reviews', courses.dialogField('Question 1'));
    await courses.dialogButton('Add assignment').click();
    await expect(courses.dialog.getByRole('status').getByText(/A short note/)).toBeVisible();
  });

  await test.step('a poll', async () => {
    await courses.dialogButton('Done').click();
    await courses.startItem(D.practice, 'Poll');
    await courses.dialog
      .getByRole('textbox', { name: 'Question', exact: true })
      .fill('What would help you most this month?');
    await write('Answer 1', 'Practice calls');
    await write('Answer 2', 'A checklist');
    await courses.dialogButton('Add answer').click();
    await write('Answer 3', 'Time with a coach');
    await takePicture(page, 'author-3-poll', courses.dialogField('Answer 2'));
  });
});

test('pictures of a pass grade, categories and a corrected score', async ({
  page,
  signInAs,
  isMobile,
}) => {
  const courses = new CoursesPage(page);
  await signInAs('admin');
  await courses.openCourse(COURSES.crowded);
  await courses.openTab('Details');
  const card = courses.main.getByRole('group', { name: 'Grades', exact: true });
  const write = (name: string, value: string) =>
    card.getByRole('textbox', { name, exact: true }).fill(value);

  await test.step('what counts, and the pass grade', async () => {
    await card.getByRole('switch', { name: 'Give a course grade' }).click();
    await card.getByRole('button', { name: 'Change more grade settings' }).click();
    await write('Pass grade in percent', '70');
    await card.getByRole('button', { name: 'Add category' }).click();
    await write('Category 1', 'Practice');
    await card.getByRole('button', { name: 'Add category' }).click();
    await write('Category 2', 'Exams');
    await write('Weight of category 2', '3');
    await card.getByRole('combobox', { name: 'Category of Final test' }).click();
    await page.getByRole('option', { name: 'Exams' }).click();
    await expect(card.getByText('Counts 75%')).toBeVisible();
    const pass = card.getByRole('textbox', { name: 'Pass grade in percent', exact: true });
    await takePicture(page, 'grades-1-settings', pass);
    await card.getByRole('button', { name: 'Save changes' }).click();
    await expect(card.getByText('Grade settings saved.')).toBeVisible();
  });

  await test.step('a score is corrected', async () => {
    const name = 'Scores by person and lesson';
    const { main, dialog } = courses;
    await courses.open(`${REPORT_PATH}/${COURSES.crowded}/gradebook`);
    const people = main.getByRole('table', { name }).or(main.getByRole('list', { name }));
    await people.getByRole('button').first().click();
    await page.getByRole('button', { name: 'Details of Final test' }).click();
    await dialog.getByLabel('New score, 0 to 100').fill('77');
    await dialog.getByLabel('Reason').fill('Marked again after a talk');
    await courses.dialogButton('Save score').click();
    const history = dialog.getByText('Mock trainer');
    await expect(history).toBeVisible();
    await takePicture(page, 'grades-2-correction', history);

    await courses.dialogButton('Back').click();
    await expect(dialog.getByText('77%, corrected')).toBeVisible();
    // A phone says the scores of one person here. A wide page has them all in its table.
    if (!isMobile) {
      await page.keyboard.press('Escape');
      await expect(dialog).toHaveCount(0);
      await expect(people.getByText('77%').first()).toBeVisible();
    }
    await takePicture(page, 'grades-3-gradebook');
  });
});
