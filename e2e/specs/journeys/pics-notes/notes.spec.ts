import { randomUUID } from 'node:crypto';
import type { APIRequestContext, Page } from '@playwright/test';
import { MAX_NOTE_LENGTH, MAX_NOTES } from '@open-lms/contracts';
import { expect, test } from '../../../fixtures/learner';
import { expectNoA11yViolations } from '../../../helpers/a11y';
import { pickTheme } from '../../../helpers/learner-theme';
import { noMockApi } from '../../../helpers/mock-api';
import { itemId, MODULE_COURSES } from '../../../mock-api/module-courses';
import { MOCK_API_PORT } from '../../../mock-api/personas';
import { LearnerModulesPage } from '../../../pages/learner-modules-page';
import { takePicture } from './take-picture';

const COURSE = MODULE_COURSES.onboarding;
const LESSON = `/courses/${COURSE}/items/${itemId('onboarding', 1)}`;
const NEXT = { link: /^Next lesson/, heading: 'Why price objections happen' };
/** The Room shows a lesson over its course, without a way to the next one. */
const CLOSE = { link: 'Close and go back to Sales onboarding', heading: 'Sales onboarding' };
const SHORT = 'Ask about the price before the call, and write down what they say.';
const SAVES = /\/learner-api\/me\/notes(\?|$)/;
const refusedWith = (status: number) => [
  new RegExp(`^HTTP ${status}: \\S+/learner-api/me/notes`),
  new RegExp(`status of ${status}`),
];

/** So many characters, with a number in each line that tells them apart. */
const wordsOf = (length: number): string =>
  Array.from({ length }, (_one, line) => `${line + 1}. Ask about the price before the call.\n`)
    .join('')
    .slice(0, length);

/** As many notes as a person can have but one, in a lesson the test does not open. */
async function almostFull(request: APIRequestContext, token: string): Promise<void> {
  for (let note = 1; note < MAX_NOTES; note += 1) {
    const saved = await request.post(`http://localhost:${MOCK_API_PORT}/me/notes`, {
      headers: { authorization: `Bearer ${token}` },
      data: {
        ...{ id: randomUUID(), courseId: COURSE, itemId: itemId('onboarding', 3) },
        ...{ text: `Note ${note}`, atSeconds: null },
      },
    });
    expect(saved.ok()).toBe(true);
  }
}

const openNotes = (page: Page) =>
  page.getByRole('main').getByText('Notes', { exact: true }).click();

/** Writes in the first lesson, and leaves it. */
async function writeAndLeave(page: Page, text: string, way: typeof NEXT | typeof CLOSE) {
  await new LearnerModulesPage(page).open(LESSON);
  await openNotes(page);
  await page.getByRole('textbox', { name: 'Your note' }).fill(text);
  await page.getByRole('main').getByRole('link', { name: way.link }).click();
  // The dialog can be there already, and hides the page from a screen reader.
  const heading = { level: 1, name: way.heading, includeHidden: true };
  await expect(page.getByRole('heading', heading)).toBeVisible();
}

const LOOKS = [
  { look: 'atlas', theme: 'atlas', way: NEXT },
  { look: 'paper', theme: 'paper', way: NEXT },
  { look: 'room', theme: 'studio', way: CLOSE },
] as const;

test.skip(noMockApi, 'signs in through the mock API');

for (const { look, theme, way } of LOOKS) {
  test.describe(look, () => {
    test.beforeEach(async ({ request, signInAs }) => {
      await pickTheme(request, await signInAs('it-admin'), theme);
    });

    test('a picture of a note that was refused', async ({ pageExpecting, signInAs }) => {
      const page = await pageExpecting(refusedWith(404));
      await signInAs('modules-learner');
      await page.route(SAVES, (route) =>
        route.request().method() === 'POST'
          ? route.fulfill({ status: 404, json: { error: { code: 'not_found', requestId: null } } })
          : route.continue(),
      );
      await writeAndLeave(page, SHORT, way);
      const unsaved = page.getByRole('dialog', { name: 'Your note is not saved' });
      await expect(unsaved).toContainText('This lesson is closed now');
      await expect(unsaved).toContainText(SHORT);
      await expectNoA11yViolations(page);
      await takePicture(page, `notes-1-refused-${look}`);
    });

    test('a picture of a long rest at the most notes', async ({
      pageExpecting,
      request,
      signInAs,
    }) => {
      const page = await pageExpecting(refusedWith(409));
      await almostFull(request, await signInAs('modules-learner'));
      const text = wordsOf(3 * MAX_NOTE_LENGTH);
      await writeAndLeave(page, text, way);
      const unsaved = page.getByRole('dialog', { name: 'Your note is not saved' });
      await expect(unsaved).toContainText('You have 500 notes, which is the most.');
      // The first part took the last place.
      await expect(unsaved).not.toContainText('1. Ask about the price before the call.\n2. ');
      await expect(unsaved).toContainText(text.slice(-100));
      await expectNoA11yViolations(page);
      await takePicture(page, `notes-2-most-notes-${look}`);
      await unsaved.getByRole('button', { name: 'Close' }).last().click();
      await expect(unsaved).toHaveCount(0);
    });
  });
}

test('a note of 4,500 characters comes back as three notes', async ({ page, signInAs }) => {
  const saves: number[] = [];
  page.on('response', (answer) => {
    if (answer.request().method() === 'POST' && SAVES.test(answer.url())) {
      saves.push(answer.status());
    }
  });
  await signInAs('modules-learner');
  const text = wordsOf(4500);
  await writeAndLeave(page, text, NEXT);
  await expect.poll(() => saves).toEqual([200, 200, 200]);
  await expect(page.getByRole('dialog')).toHaveCount(0);

  await new LearnerModulesPage(page).previous.click();
  await expect(page).toHaveURL(new RegExp(`${LESSON}$`));
  await openNotes(page);
  const notes = page.locator('[data-notes] li p:not([role])');
  await expect(notes).toHaveCount(3);
  const parts = await notes.allTextContents();
  expect(parts.join('')).toBe(text);
  for (const part of parts) {
    expect(part.length).toBeLessThanOrEqual(MAX_NOTE_LENGTH);
  }
  await takePicture(page, 'notes-3-three-notes', notes.first());
});
