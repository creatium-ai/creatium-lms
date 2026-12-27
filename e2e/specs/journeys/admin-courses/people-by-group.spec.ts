import { readFile } from 'node:fs/promises';
import type { Page } from '@playwright/test';
import { expect, test } from '../../../fixtures/learner';
import { noMockApi } from '../../../helpers/mock-api';
import { controlPeople } from '../../../helpers/people-api';
import { expectSound } from '../../../helpers/sound';
import { COURSES } from '../../../mock-api/courses-data';
import { GROUP_FIXTURES } from '../../../mock-api/groups-data';
import { UNITS } from '../../../mock-api/org-tree-data';
import { CoursesPage, REPORT_PATH } from '../../../pages/courses-page';

test.skip(noMockApi, 'signs in through the mock API');

const REPORT = `${REPORT_PATH}/${COURSES.crowded}?course=Data+privacy`;

async function peopleInFile(page: Page, courses: CoursesPage): Promise<string[]> {
  const saved = page.waitForEvent('download');
  await courses.button('Export CSV').click();
  const text = await readFile(await (await saved).path(), 'utf8');
  return text.trimEnd().split('\r\n').slice(1);
}

for (const { name, open } of [
  {
    name: 'the People tab',
    open: async (courses: CoursesPage) => {
      await courses.openCourse(COURSES.crowded);
      await courses.openTab('People');
    },
  },
  { name: 'Analytics', open: (courses: CoursesPage) => courses.open(REPORT) },
]) {
  test(`one team with the teams below it, on the page, in its address and in the file: ${name}`, async ({
    page,
    signInAs,
  }) => {
    const courses = new CoursesPage(page);
    await signInAs('admin');
    await open(courses);
    await expect(courses.learnerNames).toHaveCount(50);
    await courses.showPeopleOf('Sales');
    await expect(page).toHaveURL(new RegExp(`team=${UNITS.sales}`));
    await expect(
      courses.main.getByText('Only Sales, a division, and the teams below it.'),
    ).toBeVisible();
    await expect(courses.learnerNames).not.toHaveCount(50);
    await expect(courses.amongFilter).toBeFocused();
    await expectSound(page);
    const shown = await courses.learnerNames.count();
    expect(await peopleInFile(page, courses)).toHaveLength(shown);

    await test.step('a link that was sent opens the same, and a status leaves fewer', async () => {
      await page.reload();
      await expect(courses.amongFilter).toHaveAccessibleName('Team or group: Sales');
      await expect(courses.learnerNames).toHaveCount(shown);
      await courses.showLearners('Done');
      await expect(page).toHaveURL(/team=.*status=finished/);
      await expect(courses.learnerNames).not.toHaveCount(shown);
      await expect(courses.amongFilter).toHaveAccessibleName('Team or group: Sales');
    });

    await test.step('“Everyone” takes the team away and leaves the status', async () => {
      await courses.showPeopleOf('Everyone', 'All teams and groups');
      await expect(page).toHaveURL(/status=finished/);
      expect(page.url()).not.toContain('team=');
      await expect(courses.learnerNames).toHaveCount(50);
    });
  });
}

test('the tab of a course still counts everyone', async ({ page, signInAs }) => {
  const courses = new CoursesPage(page);
  const tab = courses.main.getByRole('tab', { name: /^People/ });
  await signInAs('admin');
  await courses.openCourse(COURSES.crowded);
  // The number comes a moment after the tab.
  await expect(tab).toHaveText(/\d/);
  const everyone = await tab.textContent();
  await courses.open(`/admin/courses/${COURSES.crowded}?team=${UNITS.sales}`);
  await expect(tab).toHaveAttribute('aria-selected', 'true');
  await expect(tab).toHaveText(everyone!);
});

test('one group goes on over the pages of the list', async ({ page, signInAs }) => {
  const courses = new CoursesPage(page);
  await signInAs('admin');
  await courses.open(REPORT);
  await courses.showPeopleOf('All staff');
  await expect(courses.main.getByText('Only All staff, a group.')).toBeVisible();
  await courses.main.getByRole('button', { name: 'Next' }).click();
  await expect(page).toHaveURL(new RegExp(`group=${GROUP_FIXTURES.large}.*after=`));
  await expect(courses.amongFilter).toHaveAccessibleName('Team or group: All staff');
  await expect(courses.learnerNames.first()).toBeVisible();
});

test('a group and a status that leave nobody name both, and only the group goes', async ({
  page,
  signInAs,
}) => {
  const courses = new CoursesPage(page);
  await signInAs('admin');
  await courses.open(`${REPORT}&group=${GROUP_FIXTURES.empty}&status=late`);
  await expect(courses.main.getByText('Nobody in Empty group is overdue')).toBeVisible();
  await expect(courses.button('Export CSV')).toBeDisabled();
  await expectSound(page);
  await courses.button('Show all learners').click();
  await expect(courses.amongFilter).toHaveAccessibleName('Team or group: All teams and groups');
  await expect(courses.learnerFilter).toHaveAccessibleName('Show: Overdue');
  await expect(courses.learnerNames).toHaveCount(1);
});

test('a team that is gone is an empty list with words, not an error', async ({
  page,
  signInAs,
}) => {
  const courses = new CoursesPage(page);
  await signInAs('admin');
  await courses.open(`${REPORT}&team=99999999-9999-4999-8999-999999999999`);
  const words = courses.main.getByText('This team or group is gone, or you cannot see it');
  await expect(words).toBeVisible();
  await expectSound(page);
  await courses.button('Show all learners').click();
  await expect(courses.learnerNames).toHaveCount(50);
});

test('a manager finds their own teams alone, and no groups', async ({ page, signInAs }) => {
  const courses = new CoursesPage(page);
  await signInAs('unit-manager');
  await courses.open(REPORT);
  await expect(courses.amongFilter).toHaveAccessibleName('Team: All teams');
  await courses.amongFilter.click();
  await expect(courses.amongChoices).toHaveText([/^Everyone/, /^Engineering/]);
  await courses.amongSearch.fill('Sales');
  await expect(page.getByText('No matches')).toBeVisible();
  await courses.amongSearch.fill('Platform');
  await courses.amongChoices.filter({ hasText: 'Platform' }).click();
  await expect(
    courses.main.getByText('Only Platform, a division in Engineering, and the teams below it.'),
  ).toBeVisible();
  await expectSound(page);

  await test.step('a team or group they may not see says the same as one that is gone', async () => {
    for (const other of [`team=${UNITS.sales}`, `group=${GROUP_FIXTURES.large}`]) {
      await courses.open(`${REPORT}&${other}`);
      await expect(
        courses.main.getByText('This team or group is gone, or you cannot see it'),
      ).toBeVisible();
    }
  });
});

test('a group renamed or deleted while the page is open never shows or saves more people', async ({
  pageExpecting,
  request,
  signInAs,
}) => {
  const page = await pageExpecting([/^HTTP 404: \S+\/export/, /status of 404/]);
  const courses = new CoursesPage(page);
  const token = await signInAs('admin');
  const id = GROUP_FIXTURES.large;
  await courses.open(`${REPORT}&group=${id}`);
  await expect(courses.amongFilter).toHaveAccessibleName('Team or group: All staff');
  await expect(courses.learnerNames).toHaveCount(50);

  await test.step('a new name is on the next page, with the same people', async () => {
    await controlPeople(request, token, { op: 'editGroup', id, patch: { name: 'Whole staff' } });
    await courses.main.getByRole('button', { name: 'Next' }).click();
    await expect(courses.amongFilter).toHaveAccessibleName('Team or group: Whole staff');
    await expect(courses.main.getByText('Only Whole staff, a group.')).toBeVisible();
  });

  await test.step('once it is deleted there is no file, and the page says why', async () => {
    await controlPeople(request, token, { op: 'removeGroup', id });
    const saved: unknown[] = [];
    page.on('download', (file) => saved.push(file));
    await courses.button('Export CSV').click();
    await expect(courses.main.getByRole('alert')).toHaveText(
      'There is no file: this course, team or group is gone, or you cannot see it. Reload the page.',
    );
    expect(saved).toEqual([]);
    await expectSound(page);
  });

  await test.step('the next page has nobody, and never everyone', async () => {
    await courses.main.getByRole('button', { name: 'Next' }).click();
    const words = courses.main.getByText('This team or group is gone, or you cannot see it');
    await expect(words).toBeVisible();
    await expect(courses.learnerNames).toHaveCount(0);
  });
});

test('a link whose team was cut short shows nobody, not everyone', async ({ page, signInAs }) => {
  const courses = new CoursesPage(page);
  await signInAs('admin');
  await courses.open(`${REPORT}&team=${UNITS.sales.slice(0, 20)}`);
  const words = courses.main.getByText('This team or group is gone, or you cannot see it');
  await expect(words).toBeVisible();
  await expect(courses.learnerNames).toHaveCount(0);
});
