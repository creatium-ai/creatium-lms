import type { Locator, Page } from '@playwright/test';
import { expect, test } from '../../../fixtures/learner';
import { pickTheme } from '../../../helpers/learner-theme';
import { change } from '../../../helpers/learning';
import { noMockApi } from '../../../helpers/mock-api';
import { COURSE_IDS } from '../../../mock-api/courses';
import { LearnerPage } from '../../../pages/learner-page';

const endsAt = '2026-01-14T23:59:59.000Z';
const SIZES = [
  { width: 1280, height: 900 },
  { width: 768, height: 1024 },
  { width: 390, height: 844 },
];
const TITLES = { one: 'Safety', two: 'Handling and storing hazardous substances at every site' };

test.skip(noMockApi, 'signs in through the mock API');

/** Where the words of an element are, not the box around them, which may keep room for more. */
const linesOf = (words: Locator): Promise<{ top: number; bottom: number }> =>
  words.evaluate((element) => {
    const { top } = element.getBoundingClientRect();
    const range = document.createRange();
    range.selectNodeContents(element);
    const lines = new Set([...range.getClientRects()].map((line) => Math.round(line.top)));
    const shown = Math.min(lines.size, 2);
    return { top, bottom: top + shown * parseFloat(getComputedStyle(element).lineHeight) };
  });

/** No course of the mock has a name this long that is also completed. */
const nameAll = (page: Page, title: string): Promise<void> =>
  page.locator('main li h2').evaluateAll((names, text) => {
    for (const name of names) {
      name.textContent = text;
    }
  }, title);

test('Room: the end of the access stands under the title, clear of the number', async ({
  page,
  request,
  signInAs,
}) => {
  const learner = new LearnerPage(page);
  await pickTheme(request, await signInAs('admin'), 'studio');
  const token = await signInAs('finished-learner');
  await change(request, token, { action: 'set-end', courseId: COURSE_IDS.induction, endsAt });
  await learner.open('/learner');
  const cards = learner.main.getByRole('listitem');
  const ended = cards.filter({ hasText: 'Your access ended' });
  const words = ended.getByText(/^Your access ended/);
  const title = ended.getByRole('heading');
  await expect(words).toHaveCSS('font-weight', '300');
  for (const [lines, text] of Object.entries(TITLES)) {
    for (const size of SIZES) {
      await test.step(`${lines} at ${size.width}`, async () => {
        await page.setViewportSize(size);
        await nameAll(page, text);
        const why = (await words.locator('xpath=..').boundingBox())!;
        const score = (await ended.getByText(/^100/).boundingBox())!;
        expect(Math.round(why.y - (await linesOf(title)).bottom)).toBe(4);
        expect(score.y - (why.y + why.height)).toBeGreaterThanOrEqual(8);
        const opens = cards.getByRole('link', { name: /^Open/ });
        const [one, other] = await opens.evaluateAll((all) =>
          all.map((link) => link.getBoundingClientRect().top),
        );
        expect(one).toBe(other);
      });
    }
  }
});
