import type { Locator, Page } from '@playwright/test';
import { expect, test } from '../../../fixtures/test';
import { courseRequests } from '../../../helpers/courses-api';
import { noMockApi } from '../../../helpers/mock-api';
import { EDGE_SIZES, SIZES } from '../../../helpers/sizes';
import { expectSound } from '../../../helpers/sound';
import { expectTouchTarget } from '../../../helpers/targets';
import { COURSES } from '../../../mock-api/courses-data';
import { GROUP_FIXTURES } from '../../../mock-api/groups-data';
import { CoursesPage } from '../../../pages/courses-page';
import { GroupsPage } from '../../../pages/groups-page';

const PUBLISHED = 'Handling price objections';
const DRAFT = 'Renewal call practice';

test.skip(noMockApi, 'signs in through the mock API');

async function chooseCourse(page: Page, dialog: Locator, title: string): Promise<void> {
  await dialog.getByRole('button', { name: /^Course/ }).click();
  await page.getByRole('combobox', { name: 'Search courses' }).fill(title);
  // The list first opens unfiltered and still moves, so a click then can miss.
  await expect(page.getByRole('option').first()).toContainText(title);
  await page.getByRole('option').first().click();
}

test('an admin reaches a group from Enroll people', async ({ page, signInAs, request }) => {
  const courses = new CoursesPage(page);
  const token = await signInAs('admin');
  await courses.openCourse(COURSES.link);
  await courses.button('Enroll people').click();
  await courses.dialogButton('Assign to a group or team').click();
  await courses.chooseAudience('Book club');
  await expect(
    courses.dialog.getByText('2 people will get this course. 1 more has it already.'),
  ).toBeVisible();
  await expectSound(page);
  await courses.dialogButton('Assign').click();
  await expect(courses.main.getByText('Book club now has this course.')).toBeVisible();
  await expect(courses.dialog).toHaveCount(0);
  const saved = (await courseRequests(request, token)).filter((line) =>
    /^POST .*-rules$/.test(line),
  );
  expect(saved).toHaveLength(1);
});

test('an admin gives a group a course from its page', async ({ page, signInAs, isMobile }) => {
  const groups = new GroupsPage(page);
  await signInAs('admin');
  await groups.openGroup(GROUP_FIXTURES.byHand);
  const give = groups.button('Give a course');
  const dialog = page.getByRole('dialog', { name: 'Give a course to Book club' });
  const save = dialog.getByRole('button', { name: 'Assign', exact: true });
  const pick = async (title: string): Promise<void> => {
    await give.click();
    await chooseCourse(page, dialog, title);
    await expect(dialog.getByText(/will get this course|has this course already/)).toBeVisible();
  };
  if (isMobile) {
    await expectTouchTarget(give, 'Give a course');
  }

  await test.step('the count comes first, then the message', async () => {
    await pick(PUBLISHED);
    await expectSound(page);
    await save.click();
    await expect(groups.main.getByText(`Book club now has ${PUBLISHED}.`)).toBeVisible();
    await expect(dialog).toHaveCount(0);
  });

  await test.step('giving it again changes nothing', async () => {
    await pick(PUBLISHED);
    await save.click();
    const again = `Book club had ${PUBLISHED} already, so nothing changed.`;
    await expect(groups.main.getByText(again)).toBeVisible();
  });

  await test.step('another due date cannot be saved, with what to do', async () => {
    await pick(PUBLISHED);
    await expect(
      dialog.getByText('This group has this course already, without a due date.'),
    ).toBeVisible();
    await dialog.getByRole('checkbox', { name: 'Set a due date' }).check();
    await dialog.getByLabel('Due date', { exact: true }).fill('2999-01-12');
    await expect(dialog.getByText(/open the course, go to Details, and choose/)).toBeVisible();
    await expect(save).toBeDisabled();
    await expectSound(page);
    await dialog.getByRole('button', { name: 'Cancel' }).click();
  });

  await test.step('a draft is marked in the search', async () => {
    await give.click();
    await dialog.getByRole('button', { name: /^Course/ }).click();
    await page.getByRole('combobox', { name: 'Search courses' }).fill(DRAFT);
    await expect(page.getByRole('option').first()).toContainText(DRAFT);
    await expect(page.getByRole('option').first()).toContainText('Draft');
    // Checked with the list closed: on a phone the open list lies over a member's name on the page
    // behind the dialog, which axe then counts as a target that is too small.
    await page.keyboard.press('Escape');
    await expect(page.getByRole('option')).toHaveCount(0);
    await expectSound(page);
  });
});

test('a group with nobody in it can be given a course', async ({ page, signInAs }) => {
  const groups = new GroupsPage(page);
  await signInAs('admin');
  await groups.openGroup(GROUP_FIXTURES.empty);
  await groups.button('Give a course').click();
  const dialog = page.getByRole('dialog', { name: 'Give a course to Empty group' });
  await chooseCourse(page, dialog, PUBLISHED);
  await expect(dialog.getByText(/^Nobody is in it yet/)).toBeVisible();
  await dialog.getByRole('button', { name: 'Assign', exact: true }).click();
  await expect(groups.main.getByText(`Empty group now has ${PUBLISHED}.`)).toBeVisible();
});

test('the buttons and dialogs are whole at every size', async ({ page, signInAs }) => {
  // 33 accessibility checks, of two to five seconds each on a busy machine.
  test.setTimeout(240_000);
  const groups = new GroupsPage(page);
  const courses = new CoursesPage(page);
  await signInAs('admin');
  const atEverySize = async (targets: Locator[]): Promise<void> => {
    for (const { name, width, height } of [...EDGE_SIZES, ...SIZES]) {
      await test.step(`${name}, ${width} x ${height}`, async () => {
        await page.setViewportSize({ width, height });
        for (const target of targets) {
          await target.scrollIntoViewIfNeeded();
          await expect(target).toBeInViewport({ ratio: 1 });
        }
        await expectSound(page);
      });
    }
  };
  const dialogButtons = ['Cancel', 'Assign'].map((name) =>
    page.getByRole('dialog').getByRole('button', { name, exact: true }),
  );

  await groups.openGroup(GROUP_FIXTURES.byHand);
  await atEverySize([groups.button('Give a course'), groups.button('Add people')]);
  await groups.button('Give a course').click();
  await atEverySize(dialogButtons);

  await courses.openCourse(COURSES.link);
  await courses.button('Enroll people').click();
  await atEverySize([courses.dialogButton('Assign to a group or team')]);
});
