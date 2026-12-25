import type { Locator } from '@playwright/test';
import { expect, test } from '../../../fixtures/test';
import { noMockApi } from '../../../helpers/mock-api';
import { expectSound } from '../../../helpers/sound';
import { UNITS } from '../../../mock-api/org-tree-data';
import { OrgTreePage } from '../../../pages/org-tree-page';

const HOW_THEY_DO = /(\d+ of \d+ done|No courses)( · (last learned .+|not started))?/;
const PHONE = 390;
const WIDTHS = [360, PHONE, 768, 1024, 1280, 1920];

test.skip(noMockApi, 'signing in needs the mock API');
test.skip(({ isMobile }) => isMobile, 'sets its own sizes');

async function boxOf(part: Locator): Promise<{ x: number; y: number; width: number }> {
  const box = await part.boundingBox();
  expect(box, 'it is drawn').not.toBeNull();
  return box ?? { x: 0, y: 0, width: 0 };
}

for (const width of WIDTHS) {
  test(`how each person of a team is doing, at ${width}`, async ({ page, signInAs }) => {
    const org = new OrgTreePage(page);
    await page.setViewportSize({ width, height: 900 });
    await signInAs('it-admin');
    await org.open(UNITS.web);
    await expect(org.people).toHaveCount(8);
    await expect(org.people).toHaveText(Array.from({ length: 8 }, () => HOW_THEY_DO));
    await expectSound(page);

    const rows = org.people.filter({ hasText: ' done · ' });
    const bars = rows.locator('[aria-hidden]:has(> i)');
    const [bar, next, name] = [
      await boxOf(bars.nth(0)),
      await boxOf(bars.nth(1)),
      await boxOf(rows.nth(0).getByRole('link')),
    ];
    expect(next.x, 'bars stand under each other').toBeCloseTo(bar.x, 0);
    expect(next.width).toBeCloseTo(bar.width, 0);
    if (width <= PHONE) {
      expect(bar.x, 'a phone has the bar under the name').toBeCloseTo(name.x, 0);
    } else {
      expect(bar.x, 'the bar has a column of its own').toBeGreaterThan(name.x + name.width);
    }
  });
}

for (const width of [768, 820]) {
  test(`an email stays on one line beside the columns, at ${width}`, async ({ page, signInAs }) => {
    const org = new OrgTreePage(page);
    await page.setViewportSize({ width, height: 900 });
    await signInAs('it-admin');
    await org.open(UNITS.finance);
    const emails = org.people.getByText(/@example\.org$/);
    await expect(emails).toHaveCount(11);
    const drawn = await emails.evaluateAll((lines) =>
      lines.map((line) => ({
        lines: Math.round(line.clientHeight / Number.parseFloat(getComputedStyle(line).lineHeight)),
        cut: line.scrollWidth - line.clientWidth,
      })),
    );
    expect(drawn).toEqual(Array.from({ length: 11 }, () => ({ lines: 1, cut: 0 })));

    await test.step('one that is too long is cut at its end, not broken', async () => {
      const first = emails.first();
      const height = await first.evaluate((line) => line.clientHeight);
      await first.evaluate((line) => {
        line.textContent = `${'a.very.long.mailbox.'.repeat(4)}end@example.org`;
      });
      expect(await first.evaluate((line) => line.clientHeight)).toBe(height);
      await expectSound(page);
    });
  });
}

test('a manager sees how the people of their own team are doing', async ({ page, signInAs }) => {
  const org = new OrgTreePage(page);
  await signInAs('unit-manager');
  await org.open(UNITS.engineering);
  await expect(org.people).toHaveText(Array.from({ length: 3 }, () => HOW_THEY_DO));
});
