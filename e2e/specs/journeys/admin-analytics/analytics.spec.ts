import { readFile } from 'node:fs/promises';
import type { Page } from '@playwright/test';
import { expect, test } from '../../../fixtures/learner';
import { expectNoHorizontalOverflow } from '../../../helpers/layout';
import { controlCourses } from '../../../helpers/courses-api';
import { atEverySize } from '../../../helpers/every-size';
import { noMockApi } from '../../../helpers/mock-api';
import { expectSound } from '../../../helpers/sound';
import { expectTouchTarget } from '../../../helpers/targets';
import { COURSES } from '../../../mock-api/courses-data';
import { UNITS } from '../../../mock-api/org-tree-data';
import { BROKEN_REQUEST_ID } from '../../../mock-api/personas';
import { CoursesPage, REPORT_PATH } from '../../../pages/courses-page';

// How many teams and courses the overview shows, and how many a whole list has on a page.
const PREVIEW_SIZE = 5;
const PAGE_SIZE = 20;
// The divisions and teams at the top of the mock organisation.
const TOP_TEAMS = 7;
// The filter opens with every team, and typing before that list is in cancels it. Only the list
// with an empty search: a search that fails, or an error answer, still fails the test.
const FIRST_TEAMS_LEFT = /^request failed: \S+\/admin\/analytics\/teams\?q= \(net::ERR_ABORTED\)$/;

test.skip(noMockApi, 'signs in through the mock API');

// The line under the heading is not drawn on a phone, so these tests only ask that it is there.

const figure = (page: Page, label: string) =>
  page.getByRole('region', { name: 'Learning in numbers' }).locator('dl > div', {
    has: page.getByText(label, { exact: true }),
  });

test('an admin reads the figures for a period and opens the learners of a course', async ({
  page,
  signInAs,
  isMobile,
}) => {
  test.slow();
  const courses = new CoursesPage(page);
  await signInAs('admin');
  await courses.open(REPORT_PATH);
  await expect(figure(page, 'Enrolled').locator('small')).toHaveText('76 more');
  await expect(figure(page, 'Enrolled').getByRole('definition')).toMatchAriaSnapshot(
    '- definition: 423 76 more than in the 30 days before',
  );
  await expect(figure(page, 'Completed').locator('small')).toHaveText('18 more');
  await expect(figure(page, 'Completion rate').locator('small')).toHaveText(/^\d+ of \d+$/);
  await expect(figure(page, 'Active learners').getByRole('definition')).toHaveText('118');
  await expect(courses.cards).toHaveCount(PREVIEW_SIZE);

  await test.step('what is counted is said when it is asked for, on a phone too', async () => {
    const whatCounts = courses.main.getByText(/^Enrolled and Completed also count/);
    const fold = courses.main.getByText('What is counted', { exact: true });
    await expect(whatCounts).toBeHidden();
    await expect(whatCounts).toHaveText(/Days end at \d\d:\d\d UTC\.$/);
    await expect(courses.main.getByRole('region', { name: 'Learning activity' })).not.toContainText(
      'Days end at',
    );
    if (isMobile) {
      await expectTouchTarget(fold, 'What is counted');
    }
    const [figures, line] = await Promise.all([
      courses.main.locator('dl').boundingBox(),
      fold.boundingBox(),
    ]);
    expect(line!.y - (figures!.y + figures!.height), 'close under them').toBeLessThanOrEqual(12);
    await fold.click();
    await expect(whatCounts).toBeVisible();
    await expectSound(page);
  });

  await test.step('Enrolled is told apart by its dashes, beside its name too', async () => {
    const chart = courses.main.getByRole('region', { name: 'Learning activity' });
    const [completed, enrolled] = [
      chart.locator('.recharts-line-curve').nth(0),
      chart.locator('.recharts-line-curve').nth(1),
    ];
    // The dashes come once the line is drawn.
    await expect(enrolled).toHaveAttribute('stroke-dasharray', /^6(px)?,? 4/);
    await expect(completed).not.toHaveAttribute('stroke-dasharray', /^6(px)?,? 4/);
  });

  await test.step('it fits every size', () =>
    atEverySize(page, async () => {
      await expect(figure(page, 'Active learners')).toBeVisible();
      // Two and two, or four in a row: no card ever has a line of its own.
      const layout = await courses.main.locator('dl > div').evaluateAll((cards) =>
        cards.map((card) => {
          const { top, height } = card.getBoundingClientRect();
          const label = card.querySelector('dt')!.getBoundingClientRect();
          const reading = card.querySelector('dd')!;
          const value = reading.querySelector('span')!.getBoundingClientRect();
          const note = card.querySelector('small')?.getBoundingClientRect();
          const gap = parseFloat(getComputedStyle(reading).columnGap);
          const room = reading.getBoundingClientRect().width - value.width - gap;
          return {
            top: Math.round(top),
            height: Math.round(height),
            labelFirst: label.bottom <= value.top,
            fits: card.scrollWidth <= card.clientWidth && card.scrollHeight <= card.clientHeight,
            noteFits:
              !note ||
              (note.width <= room
                ? note.left >= value.right && note.top < value.bottom
                : note.top >= value.bottom),
          };
        }),
      );
      expect(layout).toHaveLength(4);
      expect(new Set(layout.map((card) => card.height)).size).toBe(1);
      expect(layout.every((card) => card.labelFirst && card.fits)).toBe(true);
      expect(layout.every((card) => card.noteFits)).toBe(true);
      const tops = layout.map((card) => card.top);
      expect(new Set(tops).size, tops.join(' ')).toBe(tops[0] === tops[2] ? 1 : 2);
      expect(tops[0]).toBe(tops[1]);
      expect(tops[2]).toBe(tops[3]);
    }));

  await test.step('another period changes the figures and the address', async () => {
    await courses.main.getByRole('tab', { name: '7 days' }).click();
    await expect(page).toHaveURL(/\?days=7$/);
    await expect(figure(page, 'Active learners').getByRole('definition')).toHaveText('46');
    await expect(figure(page, 'Completed').locator('small')).toHaveText('1 fewer');
    await expect(figure(page, 'Completed').getByRole('definition')).toMatchAriaSnapshot(
      '- definition: 85 1 fewer than in the 7 days before',
    );
    const quarter = courses.main.getByRole('tab', { name: '90 days' });
    if (isMobile) {
      await expectTouchTarget(quarter, 'a period');
    }
    await quarter.click();
    await expect(page).toHaveURL(/\?days=90$/);
    await expect(figure(page, 'Enrolled').locator('small')).toHaveText('457 more');
    await expect(figure(page, 'Enrolled').getByRole('definition')).toMatchAriaSnapshot(
      '- definition: 1,095 457 more than in the 90 days before',
    );
    await expect(figure(page, 'Active learners').locator('small')).toHaveText('in 30 days');
  });

  await test.step('See all opens every course, for the same period', async () => {
    const all = courses.main.getByRole('link', { name: 'See all: By course' });
    if (isMobile) {
      await expectTouchTarget(all, 'See all');
    }
    await all.click();
    await expect(courses.heading('By course')).toBeVisible();
    await expect(courses.cards).toHaveCount(PAGE_SIZE);
    await atEverySize(page, async () => {
      await expect(courses.search).toBeVisible();
    });
  });

  await test.step('Next and a search keep the period', async () => {
    await courses.button('Next').click();
    await expect(page).toHaveURL(/days=90&show=courses&after=/);
    await courses.search.fill('privacy');
    await expect(courses.cards).toHaveCount(1);
    await expect(page).toHaveURL(/\?days=90&show=courses&q=privacy$/);
  });

  await test.step('a course opens its learners', async () => {
    await courses.course('Data privacy').click();
    await expect(courses.heading('Data privacy')).toBeVisible();
    await expect(courses.main.getByText('50 learners on this page')).toBeVisible();
  });
});

test('an admin narrows the page to one team and takes its numbers along', async ({
  pageExpecting,
  signInAs,
  isMobile,
}) => {
  test.slow();
  const page = await pageExpecting([FIRST_TEAMS_LEFT]);
  const courses = new CoursesPage(page);
  await signInAs('admin');
  await courses.open(REPORT_PATH);
  const teams = courses.main.getByRole('list', { name: 'Teams' });
  await expect(teams.getByRole('listitem')).toHaveCount(PREVIEW_SIZE);

  await test.step('See all lists every team, and finds one by name', async () => {
    await courses.main.getByRole('link', { name: 'See all: By team' }).click();
    await expect(teams.getByRole('listitem')).toHaveCount(TOP_TEAMS);
    await courses.main.getByRole('searchbox', { name: 'Search teams by name' }).fill('sales');
    await expect(page).toHaveURL(/\?show=teams&q=sales$/);
    await expect(teams.getByRole('link', { name: 'Sales', exact: true })).toBeVisible();
    await expectSound(page);
  });

  await test.step('a team opens with the teams under it', async () => {
    await teams.getByRole('link', { name: 'Sales', exact: true }).click();
    await expect(page).toHaveURL(/\?team=/);
    await expect(courses.main.getByText('How learning is going in Sales.')).toBeAttached();
    await expect(teams.getByRole('link', { name: 'Enterprise' })).toBeVisible();
    await expectSound(page);
  });

  await test.step('the filter finds any other team by name', async () => {
    const filter = courses.main.getByRole('button', { name: /^Team/ });
    if (isMobile) {
      await expectTouchTarget(filter, 'the team filter');
    }
    await filter.click();
    await page.getByPlaceholder('Search teams').fill('reliability');
    await page.getByRole('option', { name: /Site reliability/ }).click();
    await expect(
      courses.main.getByText('How learning is going in Site reliability.'),
    ).toBeAttached();
    await expect(teams).toHaveCount(0);
  });

  await test.step('Export saves the totals of the same team and period as a file', async () => {
    const saved = page.waitForEvent('download');
    await courses.button('Export').click();
    await page.getByRole('menuitem', { name: 'Totals, last 30 days' }).click();
    const file = await saved;
    expect(file.suggestedFilename()).toMatch(/^learning-30-days-\d{4}-\d\d-\d\d\.csv$/);
    const text = await readFile(await file.path(), 'utf8');
    expect(text).toContain(
      '"Last 30 days, including enrollments removed since","Site reliability",',
    );
    expect(text).toContain('"Now, by course",');
  });
});

test('a manager of one team sees the progress of that team, and of nobody else', async ({
  page,
  signInAs,
}) => {
  test.slow();
  const courses = new CoursesPage(page);
  await signInAs('unit-manager');
  await courses.open(REPORT_PATH);
  await expect(courses.main.getByText(/in the teams you manage/)).toBeVisible();
  await expect(figure(page, 'Completion rate')).toContainText('9 of 12');
  await expect(courses.cards).toHaveText(['Closing a sale', 'Data privacy']);
  await expect(courses.main.getByText('3 of 4 finished')).toBeVisible();
  await expect(courses.main.getByText('6 of 8 finished')).toBeVisible();
  await atEverySize(page, async () => {
    await expect(courses.cards).toHaveCount(2);
  });

  await test.step('a course opens only their people, with nothing to change', async () => {
    await courses.course('Data privacy').click();
    await expect(courses.heading('Data privacy')).toBeVisible();
    await expect(courses.learnerNames).toHaveCount(8);
    await expect(courses.button(/^(Remove|Enroll)/)).toHaveCount(0);
    await atEverySize(page, async () => {
      await expect(courses.learnerNames).toHaveCount(8);
    });
    await expectSound(page);
  });

  await test.step('a course nobody in the team has is not there', async () => {
    await courses.open(`${REPORT_PATH}/${COURSES.link}?course=Handling`);
    await expect(courses.learners).toHaveCount(0);
    await expect(courses.main.getByText(/Handling|Grace Mbeki/)).toHaveCount(0);
    await expectSound(page);
  });
});

test('the page does not get wider than a phone while the chart still has its old width', async ({
  page,
  signInAs,
}) => {
  // Holds back every new measure of a size once `data-hold` is set, as a busy browser does.
  await page.addInitScript(() => {
    window.ResizeObserver = class extends ResizeObserver {
      constructor(tell: ResizeObserverCallback) {
        super((entries, observer) => {
          if (!('hold' in document.documentElement.dataset)) {
            tell(entries, observer);
          }
        });
      }
    };
  });
  await page.setViewportSize({ width: 412, height: 839 });
  const courses = new CoursesPage(page);
  await signInAs('unit-manager');
  await courses.open(REPORT_PATH);
  const chart = courses.main.locator('.recharts-wrapper');
  await expect(chart).toBeVisible();
  const before = (await chart.boundingBox())!.width;
  await page.evaluate(() => (document.documentElement.dataset.hold = ''));
  await page.setViewportSize({ width: 320, height: 640 });
  await expect.poll(() => page.evaluate(() => window.innerWidth)).toBeLessThan(412);
  expect((await chart.boundingBox())!.width).toBeCloseTo(before, 0);
  await expectNoHorizontalOverflow(page);
});

test('a manager of one team takes only their own numbers along, and opens no other team', async ({
  page,
  signInAs,
}) => {
  const courses = new CoursesPage(page);
  await signInAs('unit-manager');
  await courses.open(REPORT_PATH);
  await expect(courses.main.getByText(/in the teams you manage/)).toBeVisible();
  await expect(figure(page, 'Completion rate').locator('small')).toHaveText('9 of 12');
  await expect(courses.main.getByRole('list', { name: 'Teams' })).toContainText('Engineering');

  const saved = page.waitForEvent('download');
  await courses.button('Export').click();
  await page.getByRole('menuitem', { name: 'Totals, last 30 days' }).click();
  const text = await readFile(await (await saved).path(), 'utf8');
  expect(text).toContain('"Your teams"');
  expect(text).toContain('"Now, by course","Data privacy",8,6,75');
  expect(text).not.toContain('Sales');
  expect(text).not.toContain('Handling');

  // A team that is not theirs, named in the address, gives nothing away.
  await courses.open(`${REPORT_PATH}?team=${UNITS.sales}`);
  await expect(courses.main.getByText(/That team is gone, or you cannot see it/)).toBeVisible();
  await expect(courses.main.getByText('Sales')).toHaveCount(0);
  await expectSound(page);
});

test('what goes wrong is said once, with a way on', async ({ page, signInAs, request }) => {
  const courses = new CoursesPage(page);
  const token = await signInAs('admin');
  await controlCourses(request, token, { op: 'fail', mode: 'broken' });
  await courses.open(REPORT_PATH);
  await expect(courses.main.getByText('Something went wrong')).toHaveCount(1);
  await expect(courses.main.getByText(BROKEN_REQUEST_ID)).toBeVisible();
  await expectSound(page);

  await controlCourses(request, token, { op: 'fail', mode: 'forbidden' });
  await courses.button('Try again').click();
  await expect(courses.main.getByText('You can no longer see learning numbers')).toBeVisible();

  await controlCourses(request, token, { op: 'fail', mode: null });
  await courses.button('Try again').click();
  await expect(figure(page, 'Enrolled')).toBeVisible();
});
