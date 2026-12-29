import { readFile } from 'node:fs/promises';
import { expect, test } from '../../../fixtures/learner';
import { controlCourses, courseRequests } from '../../../helpers/courses-api';
import { atEverySize } from '../../../helpers/every-size';
import { expectSound } from '../../../helpers/sound';
import { expectTouchTarget } from '../../../helpers/targets';
import { COURSES } from '../../../mock-api/courses-data';
import { ASSIGN_PATH, AssignFilePage } from '../../../pages/assign-file-page';
import { CoursesPage } from '../../../pages/courses-page';

const TO_ASSIGN = 'To assign (3)';
const LEFT_OUT = "Lines that can't be used (4)";
const EXISTING = 'Already assigned (1)';
const YEAR = new Date().getUTCFullYear() + 1;
const DUE = `${YEAR}-03-04`;
// Grace has "Handling price objections" already, and not "Data privacy".
const GOOD = [
  `grace.mbeki@example.org,Data privacy,${DUE},${YEAR}-06-30`,
  'ben.carter@example.org,Data privacy,,',
  `ben.carter@example.org,Renewal call practice,${DUE},`,
  'grace.mbeki@example.org,Handling price objections,,',
];
const FAULTY = [
  ...GOOD,
  'nobody@example.org,Data privacy,,',
  'ben.carter@example.org,No such course,,',
  'h.lindqvist@example.org,Data privacy,soon,',
  'BEN.CARTER@example.org,data privacy,,',
];
const SAVE = 'Save 3 assignments';

/** What the browser says of the one answer that is lost. */
const UNANSWERED = [/HTTP 500: .*\/admin-api\/courses\/assign\?/, /status of 500/];

const saves = (log: string[]): string[] =>
  log.filter((line) => line.startsWith('POST /enrolments/spreadsheet?'));

test.describe('assigning courses from a file', () => {
  test('an admin sees what a file will do, saves it, and the same file adds nobody', async ({
    page,
    signInAs,
    request,
    isMobile,
  }) => {
    const file = new AssignFilePage(page);
    const token = await signInAs('admin');

    await test.step('the way there is beside the list of courses', async () => {
      await file.openFromCourses(isMobile);
      await expect(file.heading('Assign courses from a spreadsheet')).toBeVisible();
      await expect(page).toHaveTitle('Assign courses from a spreadsheet · Your LMS admin');
      await expectSound(page);
      if (isMobile) {
        await expectTouchTarget(file.button('Choose a file'), 'choose a file');
        await expectTouchTarget(file.button('Download an example file'), 'example file');
      }
    });

    await test.step('the check names each line and saves nothing', async () => {
      await file.choose(GOOD);
      await expect(file.heading('Check assign.csv')).toBeFocused();
      await expect(file.counts).toHaveText([
        ...['3 to assign', '1 already assigned', "0 can't be used"],
      ]);
      await expect(file.lines(TO_ASSIGN)).toHaveText([
        new RegExp(`Line 2.*Grace Mbeki.*Data privacy.*Due 4 Mar ${YEAR} · Access ends 30 Jun`),
        /Line 3.*Data privacy/,
        /Line 4.*Renewal call practice.*Not published yet/,
      ]);
      await expect(file.lines(EXISTING)).toHaveText([/Line 5.*Handling price objections/]);
      await expectSound(page);
      expect(saves(await courseRequests(request, token))).toEqual([]);
    });

    await test.step('a double click saves it once', async () => {
      await file.button(SAVE).dblclick();
      await expect(file.heading('3 assignments saved')).toBeFocused();
      await expect(file.main.getByText('1 was assigned already.')).toBeVisible();
      await expectSound(page);
      expect(saves(await courseRequests(request, token))).toHaveLength(1);
    });

    await test.step('the same file again has nothing to save', async () => {
      await file.button('Assign from another file').click();
      await expect(file.heading('Choose your file')).toBeFocused();
      await file.choose(GOOD);
      await expect(file.counts.first()).toHaveText('0 to assign');
      await expect(file.main.getByText(/^Nothing to save/).first()).toBeVisible();
      await expect(file.button(/^Save/)).toHaveCount(0);
      await expectSound(page);
    });

    await test.step('the course says who has it now, and by when', async () => {
      const course = new CoursesPage(page);
      await page.goto(`/admin/courses/${COURSES.draft}`);
      await course.openTab('People');
      // The list of a phone has no dates: what opens from it has.
      const ben = isMobile
        ? await course.openLearner('Ben Carter')
        : course.learners
            .getByRole('row')
            .filter({ has: page.getByRole('button', { name: 'Ben Carter' }) });
      await expect(ben).toContainText(`4 Mar ${YEAR}`);
    });
  });

  test('lines that cannot be used are left out, and can be downloaded', async ({
    page,
    signInAs,
  }) => {
    const file = new AssignFilePage(page);
    await signInAs('admin');
    await file.open();
    await file.choose(FAULTY);
    await expect(file.lines(LEFT_OUT)).toHaveText([
      /Line 6.*nobody@example\.org.*This email is not in People/,
      /Line 7.*No course matches this.*No such course/,
      /Line 8.*The due date cannot be read/,
      /Line 9.*on line 3 too/,
    ]);
    await expectSound(page);

    const download = page.waitForEvent('download');
    await file.button('Download these lines').click();
    const text = await readFile(await (await download).path(), 'utf8');
    expect(text).toContain('line,reason,email,course,due date,access ends');
    expect(text).toContain('nobody@example.org,Data privacy');

    await file.button(`${SAVE}, leave out 4 lines`).click();
    await expect(file.heading('3 assignments saved')).toBeFocused();
    await expect(file.main.getByText('4 lines left out.')).toBeVisible();
  });

  test('when the answer is lost it asks again, and nobody gets a course twice', async ({
    pageExpecting,
    signInAs,
    request,
  }) => {
    const page = await pageExpecting(UNANSWERED);
    const file = new AssignFilePage(page);
    const token = await signInAs('admin');
    await file.open();
    await file.choose(GOOD);
    await expect(file.button(SAVE)).toBeVisible();
    await controlCourses(request, token, { op: 'lose_import' });
    await file.button(SAVE).click();
    await expect(file.heading('Finding out what was saved')).toBeVisible();
    await expect(file.heading('3 assignments are in place')).toBeVisible({ timeout: 15_000 });
    await expect(file.main.getByText(/someone else may have made some of them/)).toBeVisible();
    await expectSound(page);
    expect(saves(await courseRequests(request, token))).toHaveLength(2);
  });

  test('someone who may not assign courses is told so, and is not shown the way', async ({
    page,
    signInAs,
  }) => {
    await signInAs('author');
    const file = new AssignFilePage(page);
    await page.goto(ASSIGN_PATH);
    await expect(file.button('Choose a file')).toHaveCount(0);
    await page.goto('/admin/courses');
    await expect(file.button('New course')).toBeVisible();
    await expect(file.button('Assign from a spreadsheet')).toHaveCount(0);
    await expect(file.button('More for courses')).toHaveCount(0);
  });
});

test.describe('every size', () => {
  test.skip(({ isMobile }) => isMobile, 'one project sets every size itself');

  test('each step fits', async ({ page, signInAs }) => {
    test.slow();
    const file = new AssignFilePage(page);
    await signInAs('admin');
    await file.open();
    await atEverySize(page, () => expect(file.button('Choose a file')).toBeVisible());
    await file.choose(FAULTY);
    await atEverySize(page, () => expect(file.lines(LEFT_OUT)).toHaveCount(4));
    await file.button(/^Save/).click();
    await atEverySize(page, () => expect(file.heading('3 assignments saved')).toBeVisible());
  });
});
