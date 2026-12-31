/* global window */
import assert from 'node:assert/strict';
import { expect as check } from '@playwright/test';
import { siteWindow } from './runtime.mjs';
import { fixture, openTool } from './settings.mjs';

const expect = check.configure({ timeout: 20000 });
const DAY = 86400000;
const menu = 'today-and-next';

function samples() {
  const today = Math.floor(Date.now() / DAY) * DAY;
  const names = ['Fire safety basics', 'Lifting safely', 'Code of conduct', 'Staff handbook'];
  return names.map((title, i) => ({
    course: { title, id: '92e82ca8-98d9-435e-a496-4d0bd7e45bf' + i },
    enrolmentId: '597253e5-8cb3-44c0-83ef-e890670f535' + i,
    dueAt: new Date(today + DAY * [1, 2, 4, 4][i] - 1).toISOString(),
    state: i === 0 ? 'in_progress' : 'not_started',
    available: true,
  }));
}

async function captureSettled(page, capture, name) {
  await page.evaluate(async () => {
    await window.document.fonts.ready;
    await new Promise((resolve) =>
      window.requestAnimationFrame(() => window.requestAnimationFrame(resolve)),
    );
  });
  await capture(page, name);
}

export async function checkToday(app, first, second, capture) {
  assert.ok(await first.evaluate(() => !('today' in window)));
  fixture.courses = samples();
  const panel = await openTool(app, first, menu);
  await expect(panel.locator('article')).toHaveCount(4);
  await expect(panel.locator('#courses h2').first()).toContainText('Today');
  await expect(panel.locator('article small').first()).toHaveText('Due today');
  const win = await siteWindow(app, first);
  await expect
    .poll(() =>
      win.evaluate((w) =>
        w.webContents.executeJavaScript(
          "document.querySelector('#today').classList.contains('due')",
        ),
      ),
    )
    .toBe(true);
  await captureSettled(panel, capture, '06-today-and-next');
  await panel.getByRole('button', { name: 'Remind me about Lifting safely' }).click();
  await expect(panel.getByRole('dialog')).toBeVisible();
  await captureSettled(panel, capture, '07-remind-me');
  await panel.getByText('Save reminder').click();
  const change = panel.getByRole('button', { name: 'Change reminder for Lifting safely' });
  await expect(change).toBeVisible();
  await captureSettled(panel, capture, '08-reminder-saved');
  const other = await openTool(app, second, menu);
  await expect(other.getByRole('status').filter({ hasText: 'Nothing due' })).toBeVisible();
  await expect(other.locator('article')).toHaveCount(0);
  await other.close();
  await change.click();
  await panel.getByText('Remove').click();
  await expect(panel.getByRole('button', { name: 'Remind me about Lifting safely' })).toBeVisible();
  const closed = panel.waitForEvent('close', { timeout: 20000 });
  await panel.getByText('Fire safety basics').click();
  await closed;
  await expect(first).toHaveURL(new RegExp('/courses/' + fixture.courses[0].course.id + '$'));
  fixture.courses = [];
}
