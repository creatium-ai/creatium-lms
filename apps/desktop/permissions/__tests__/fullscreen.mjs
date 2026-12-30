/* global document */
import assert from 'node:assert/strict';
import { expect } from '@playwright/test';
import { within } from './wait.mjs';
export async function checkFullscreen(app, page, practice) {
  const full = () =>
    Promise.all(
      [page, practice].map((frame) =>
        within(
          'full screen state in ' + frame.url(),
          frame.evaluate(() => Boolean(document.fullscreenElement)),
        ),
      ),
    );
  assert.deepEqual(await full(), [false, false]);
  // A hidden window sometimes leaves its first full screen request unanswered, so ask again.
  const enter = (ask, state, wanted) =>
    expect(async () => {
      await ask();
      await expect.poll(state, { timeout: 2000 }).toEqual(wanted);
    }).toPass({ timeout: 15000 });
  const escape = () => within('Escape', page.keyboard.press('Escape'));
  await enter(() => practice.getByRole('button').click(), full, [true, true]);
  await escape();
  await expect.poll(full).toEqual([false, false]);

  await nestedAndOwn(app, page, enter, escape);
}
async function nestedAndOwn(app, page, enter, escape) {
  const content = page.frame({ url: /\/content$/ });
  const nested = () => content.evaluate(() => Boolean(document.fullscreenElement));
  await enter(() => content.getByRole('button').click(), nested, true);
  await escape();
  await expect.poll(nested).toBe(false);

  // Playwright's keys skip the event that the app listens to. These arrive like a real keyboard's.
  const pressEnter = () =>
    app.evaluate(({ webContents }, address) => {
      const target = webContents.getAllWebContents().find((item) => item.getURL() === address);
      for (const type of ['keyDown', 'char', 'keyUp']) {
        target.sendInputEvent({ type, keyCode: 'Enter' });
      }
    }, page.url());
  const own = () => page.evaluate(() => Boolean(document.fullscreenElement));
  await page.getByRole('button').focus();
  await enter(pressEnter, own, true);
  await escape();
  await expect.poll(own).toBe(false);
}
