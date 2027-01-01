import { expect, test } from '../../../fixtures/test';
import { atEverySize } from '../../../helpers/every-size';
import { noMockApi } from '../../../helpers/mock-api';
import { expectSound } from '../../../helpers/sound';
import { COURSES } from '../../../mock-api/courses-data';
import { CoursesPage } from '../../../pages/courses-page';

test.skip(noMockApi, 'signs in through the mock API');

test('the cards of Details have one size of heading and end their ways on one line', async ({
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
  const wayOf = (name: string) =>
    headingOf(name)
      .locator('..')
      .locator('a, button')
      .last()
      .evaluate((way) => way.getBoundingClientRect().right);
  await atEverySize(page, async () => {
    const sizes = new Set<string>();
    const ends = new Set<number>();
    for (const name of cards) {
      await expect(headingOf(name)).toBeVisible();
      sizes.add(await headingOf(name).evaluate((title) => getComputedStyle(title).fontSize));
      ends.add(Math.round(await wayOf(name)));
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
