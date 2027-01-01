import { expect, test } from '../../../fixtures/test';
import { atEverySize } from '../../../helpers/every-size';
import { noMockApi } from '../../../helpers/mock-api';
import { expectSound } from '../../../helpers/sound';
import { COURSES } from '../../../mock-api/courses-data';
import { CoursesPage } from '../../../pages/courses-page';

test.skip(noMockApi, 'signs in through the mock API');

test('the cards of Details have one size of heading and end on one line', async ({
  page,
  signInAs,
  isMobile,
}) => {
  test.skip(isMobile, 'sets its own sizes');
  const courses = new CoursesPage(page);
  await signInAs('admin');
  await courses.openCourse(COURSES.watched);
  await courses.openTab('Details');
  const cards = ['Course details', 'Announcements', 'Certificate', 'Grades', 'Feedback'];
  const headingOf = (name: string) => courses.main.getByRole('heading', { level: 2, name });
  // These have a heading so short that what is beside it never goes to a line of its own.
  const ways = [
    courses.main.getByRole('switch', { name: 'Issue certificates' }),
    courses.main.getByRole('switch', { name: 'Give a course grade' }),
    courses.main.getByRole('link', { name: 'Change feedback' }),
  ];
  await atEverySize(page, async () => {
    const sizes = new Set<string>();
    const ends = new Set<number>();
    for (const name of cards) {
      await expect(headingOf(name)).toBeVisible();
      sizes.add(await headingOf(name).evaluate((title) => getComputedStyle(title).fontSize));
    }
    for (const way of ways) {
      ends.add(await way.evaluate((it) => Math.round(it.getBoundingClientRect().right)));
    }
    expect([...sizes], 'the size of every heading').toHaveLength(1);
    expect([...ends], 'where every button and switch ends').toHaveLength(1);
  });
});

test('an admin turns certificates on for a course, for two years', async ({ page, signInAs }) => {
  const courses = new CoursesPage(page);
  await signInAs('admin');
  await courses.openCourse(COURSES.watched);
  await courses.openTab('Details');
  const card = courses.main.getByRole('group', { name: 'Certificate' });
  const turn = card.getByRole('switch', { name: 'Issue certificates' });
  await expect(turn).not.toBeChecked();

  await turn.click();
  await card.getByRole('combobox', { name: /Valid for/ }).click();
  await page.getByRole('option', { name: '2 years' }).click();
  await card.getByRole('button', { name: 'Preview' }).click();
  const preview = page.getByRole('dialog', { name: 'Certificate preview' });
  await expect(preview.getByText('12 March 2028')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(preview).toHaveCount(0);

  await card.getByRole('button', { name: 'Save changes' }).click();
  await expect(card.getByRole('button', { name: 'Save changes' })).toHaveCount(0);
  await expectSound(page);

  await page.reload();
  await courses.openTab('Details');
  await expect(turn).toBeChecked();
  await expect(card.getByRole('combobox', { name: /Valid for/ })).toContainText('2 years');
});
