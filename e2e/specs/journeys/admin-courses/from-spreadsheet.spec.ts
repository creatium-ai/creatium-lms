import { readFile } from 'node:fs/promises';
import { expect, test } from '../../../fixtures/learner';
import { controlCourses, courseRequests } from '../../../helpers/courses-api';
import { atEverySize } from '../../../helpers/every-size';
import { expectSound } from '../../../helpers/sound';
import { expectTouchTarget } from '../../../helpers/targets';
import { CourseSpreadsheetPage, SPREADSHEET_PATH } from '../../../pages/course-spreadsheet-page';

const TO_MAKE = 'Courses to make';
const AGAIN = /You already have 2 of these titles\. .* adds another course for each\./;
const TO_FIX = 'What to fix in the file';
const HEAD = 'course,module,lesson,kind,address,price';
const GOOD = [
  HEAD,
  'Fire safety,Before a fire,Know your exits,link,https://example.com/exits,1',
  'Fire safety,Before a fire,Ask about extinguishers,coach,https://example.com/ask,1',
  'Fire safety,After a fire,Check what you know,assessment,https://example.com/check,1',
  '"Welcome, everyone",,Meet your team,,https://example.com/team,2',
].join('\r\n');
const FAULTY = [
  HEAD,
  'Fire safety,,Know your exits,link,http://example.com/exits,1',
  'Fire safety,,,coach,https://example.com/ask,1',
  'First week,,Meet your team,game,https://example.com/team,2',
].join('\r\n');

/** What the browser says of the one answer that is lost. */
const UNANSWERED = [/HTTP 500: .*\/admin-api\/courses\/spreadsheet\?/, /status of 500/];

const imports = (log: string[]): string[] =>
  log.filter((line) => line.startsWith('POST /courses/spreadsheet?'));

test.describe('making many courses from a file', () => {
  test('an admin sees what a file will make, saves it, and finds the drafts', async ({
    page,
    signInAs,
    request,
    isMobile,
  }) => {
    const file = new CourseSpreadsheetPage(page);
    const token = await signInAs('admin');

    await test.step('it is a quiet way out of the first step of a new course', async () => {
      await file.openFromNewCourse();
      await expect(file.heading('Courses from a spreadsheet')).toBeVisible();
      await expect(page).toHaveTitle('Courses from a spreadsheet · Your LMS admin');
      const drag = file.main.getByText('Drag your file here');
      await expect(drag).toBeVisible({ visible: !isMobile });
      await expectSound(page);
      if (isMobile) {
        await expectTouchTarget(file.button('Choose a file'), 'choose a file');
        await expectTouchTarget(file.button('Download an example file'), 'example file');
      }
    });

    await test.step('the example file can be saved as it is', async () => {
      const saved = page.waitForEvent('download');
      await file.button('Download an example file').click();
      const text = await readFile(await (await saved).path(), 'utf8');
      await file.choose(text, 'courses-example.csv');
      await expect(file.button('Save 2 courses as drafts')).toBeVisible();
      await file.button('Choose another file').click();
    });

    await test.step('the check names each course and saves nothing', async () => {
      await file.choose(GOOD);
      await expect(file.heading('courses.csv')).toBeFocused();
      await expect(file.counts).toHaveText(['2 courses', '4 lessons']);
      await expect(file.lines(TO_MAKE)).toHaveText([
        /Fire safety.*2 modules, 3 lessons/,
        /Welcome, everyone.*1 module, 1 lesson/,
      ]);
      await expect(file.main.getByText('This column is not used: price.')).toBeVisible();
      await expectSound(page);
      expect(imports(await courseRequests(request, token))).toEqual([]);
    });

    await test.step('a double click saves them once', async () => {
      await file.button('Save 2 courses as drafts').dblclick();
      await expect(file.heading('2 courses saved as drafts')).toBeFocused();
      await expectSound(page);
      expect(imports(await courseRequests(request, token))).toHaveLength(1);
    });

    await test.step('they are drafts in the list', async () => {
      await file.button('See your drafts').click();
      await expect(page).toHaveURL(/\/admin\/courses\?status=draft$/);
      await expect(file.main.getByText('Fire safety', { exact: true })).toBeVisible();
      await expect(file.main.getByRole('link', { name: /Welcome, everyone/ })).toHaveCount(1);
    });

    await test.step('the same file again warns of the titles, and does not stop', async () => {
      await file.open();
      await file.choose(GOOD);
      await expect(file.counts.last()).toHaveText('2 already here');
      await expect(file.main.getByText(AGAIN)).toBeVisible();
      await expect(file.button('Save 2 courses as drafts')).toBeVisible();
    });

    await test.step('the warning is as true when two courses have each title', async () => {
      await file.button('Save 2 courses as drafts').click();
      await expect(file.heading('2 courses saved as drafts')).toBeFocused();
      await file.button('Import another file').click();
      await file.choose(GOOD);
      await expect(file.main.getByText(AGAIN)).toBeVisible();
      await expectSound(page);
    });
  });

  test('a file with faults is not saved, and each fault says where it is', async ({
    page,
    signInAs,
  }) => {
    const file = new CourseSpreadsheetPage(page);
    await signInAs('admin');
    await file.open();
    await file.choose(FAULTY);
    await expect(file.counts).toHaveText(['2 courses', '3 lessons', '3 to fix']);
    await expect(file.lines(TO_FIX)).toHaveText([
      /Line 2.*Address.*starts with https/,
      /Line 3.*Lesson.*Fill in the lesson/,
      /Line 4.*Kind.*Use link, coach, roleplay or assessment/,
    ]);
    await expect(file.button(/^Save/)).toHaveCount(0);
    await expect(file.main).not.toContainText('http://example.com');
    await expectSound(page);

    await file.button('Choose another file').click();
    await file.choose(GOOD);
    await expect(file.button('Save 2 courses as drafts')).toBeVisible();
  });

  test('when the answer is lost it asks again, and nothing is made twice', async ({
    pageExpecting,
    signInAs,
    request,
  }) => {
    const page = await pageExpecting(UNANSWERED);
    const file = new CourseSpreadsheetPage(page);
    const token = await signInAs('admin');
    await file.open();
    await file.choose(GOOD);
    await expect(file.button('Save 2 courses as drafts')).toBeVisible();
    await controlCourses(request, token, { op: 'lose_import' });
    await file.button('Save 2 courses as drafts').click();
    await expect(file.heading('Finding out what was saved')).toBeVisible();
    await expect(file.heading('2 courses saved as drafts')).toBeVisible({ timeout: 15_000 });
    const sent = imports(await courseRequests(request, token));
    expect(sent).toHaveLength(2);
    expect(new Set(sent).size).toBe(1);
    await file.button('See your drafts').click();
    await expect(file.main.getByRole('link', { name: /Welcome, everyone/ })).toHaveCount(1);
  });

  test('someone who may not make courses is told so', async ({ page, signInAs }) => {
    await signInAs('manager');
    await page.goto(SPREADSHEET_PATH);
    await expect(page.getByRole('button', { name: 'Choose a file' })).toHaveCount(0);
  });
});

test.describe('every size', () => {
  test.skip(({ isMobile }) => isMobile, 'one project sets every size itself');

  test('each step fits', async ({ page, signInAs }) => {
    test.slow();
    const file = new CourseSpreadsheetPage(page);
    await signInAs('admin');
    await file.open();
    await atEverySize(page, () => expect(file.button('Choose a file')).toBeVisible());
    await file.choose(FAULTY);
    await atEverySize(page, () => expect(file.lines(TO_FIX)).toHaveCount(3));
    await file.button('Choose another file').click();
    await file.choose(GOOD);
    await atEverySize(page, () => expect(file.lines(TO_MAKE)).toHaveCount(2));
  });
});
