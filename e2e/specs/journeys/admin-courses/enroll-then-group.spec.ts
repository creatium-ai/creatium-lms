import type { Locator } from '@playwright/test';
import { expect, test } from '../../../fixtures/test';
import { noMockApi } from '../../../helpers/mock-api';
import { SIZES } from '../../../helpers/sizes';
import { expectSound } from '../../../helpers/sound';
import { COURSES } from '../../../mock-api/courses-data';
import { CoursesPage } from '../../../pages/courses-page';

const TO_GROUP = 'Assign to a group or team';
// Lower than this, the dialog has too little room at its side for the button to step out into.
const SHORT = 500;

test.skip(noMockApi, 'signs in through the mock API');

/** Where the words of an element begin, whatever room it keeps around them. */
const wordsStartAt = (element: Locator): Promise<number> =>
  element.evaluate((node) => {
    const words = document.createRange();
    words.selectNodeContents(node);
    return words.getBoundingClientRect().left;
  });

test('people who were ticked are still ticked after the dialog of groups', async ({
  page,
  signInAs,
}) => {
  const courses = new CoursesPage(page);
  await signInAs('admin');
  await courses.openCourse(COURSES.link);
  const open = courses.button('Enroll people');
  const people = page.getByRole('dialog', { name: /^Enroll people in/ });
  const everyone = people.getByRole('list', { name: 'People to choose from' });
  const first = everyone.getByRole('checkbox').first();

  const expectStillTicked = async (): Promise<void> => {
    await expect(courses.dialog).toHaveCount(0);
    await open.click();
    await expect(people.getByText('1 person chosen')).toBeVisible();
    await expect(first).toBeChecked();
    await expect(people.getByRole('button', { name: 'Enroll 1 person' })).toBeEnabled();
  };

  await open.click();
  await first.check();
  await expect(people.getByText('1 person chosen')).toBeVisible();

  await test.step('when the dialog of groups is closed', async () => {
    await courses.dialogButton(TO_GROUP).click();
    await page
      .getByRole('dialog', { name: 'Assign this course' })
      .getByRole('button', { name: 'Cancel' })
      .click();
    await expectStillTicked();
    await expectSound(page);
  });

  await test.step('when a group got the course', async () => {
    await courses.dialogButton(TO_GROUP).click();
    await courses.chooseAudience('Book club');
    await expect(courses.dialog.getByText(/people will get this course/)).toBeVisible();
    await courses.dialogButton('Assign').click();
    const said = courses.main
      .getByRole('status')
      .filter({ hasText: 'Book club now has this course.' });
    await expect(said).toBeVisible();
    const [message, button] = [await said.boundingBox(), await open.boundingBox()];
    expect(message!.y - (button!.y + button!.height), 'room over the message').toBeGreaterThan(11);
    await expectStillTicked();
  });
});

test('a dialog that opened with the page gives the focus to its button', async ({
  page,
  signInAs,
}) => {
  const courses = new CoursesPage(page);
  await signInAs('admin');
  await courses.open(`/admin/courses/${COURSES.link}?enrol=1`);
  await expect(courses.dialogButton(TO_GROUP)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(courses.dialog).toHaveCount(0);
  await expect(courses.button('Enroll people')).toBeFocused();
});

test('the way to a group begins where the text around it begins', async ({ page, signInAs }) => {
  const courses = new CoursesPage(page);
  await signInAs('admin');
  await courses.openCourse(COURSES.link);
  await courses.button('Enroll people').click();
  const count = courses.dialog.getByText('Nobody chosen yet');
  await expect(count).toBeVisible();
  for (const { name, width, height } of SIZES.filter((size) => size.height >= SHORT)) {
    await test.step(`${name}, ${width} x ${height}`, async () => {
      await page.setViewportSize({ width, height });
      const apart = async (): Promise<number> =>
        Math.abs(
          (await wordsStartAt(courses.dialogButton(TO_GROUP))) - (await wordsStartAt(count)),
        );
      await expect.poll(apart).toBeLessThanOrEqual(1);
    });
  }
});
