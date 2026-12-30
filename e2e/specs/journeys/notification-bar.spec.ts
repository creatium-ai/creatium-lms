import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';

const web = new URL('../../../apps/web/', import.meta.url);
const learner = new URL('app/(learner)/', web);
const font = readFileSync(new URL('public/assets/site/fonts/inter.woff2', web)).toString('base64');
const sheet = (path: string) =>
  readFileSync(new URL(path + '.module.css', learner), 'utf8').replace(/:global\(([^)]+)\)/g, '$1');

// Draw the bar alone so the phone button is present even on a local install.
function home(name: string) {
  const room = name === 'Room';
  const atlas = name === 'Atlas';
  const theme = room ? 'studio' : 'paper';
  const coach = `<div class="onHome"><button class="ask" data-ask-coach>
    <span class="picture">J</span><span>Ask your coach</span></button></div>`;
  return `<!doctype html><meta name="viewport" content="width=device-width">
    <style>
      @font-face {font-family:'Inter Variable';src:url(data:font/woff2;base64,${font})}
      body {margin:0}
      ${sheet(`_themes/${theme}/shell`)}
      ${sheet(`_themes/${theme}/coach-talk`)}
      ${sheet('_themes/_shared/bar-phone')}
      ${atlas ? sheet('_themes/_shared/square-menu') : ''}
      ${sheet('learner/notifications/inbox')}
      ${sheet('learner/notifications/bar')}
    </style>
    <div class="shell ${atlas ? 'frame' : ''}" data-menu="on" ${room ? 'data-learner-theme="studio"' : ''}>
      <header class="header">
        <div class="bar">
          <a class="logo">A long name for the learning center</a>
          <nav class="nav"><a aria-current="page">Home</a><a>Courses</a>
            <a>${room ? 'Settings' : 'Progress'}</a></nav>
        </div>
        <div class="actions">
          ${atlas ? coach : ''}
          <div class="place" data-bar-phone><button class="button">
            <svg width="20" height="20"></svg><span>Mobile app</span></button></div>
          <a class="bell"></a><details class="account"><summary>Jo</summary></details>
        </div>
      </header>
    </div>`;
}

for (const name of ['Paper', 'Atlas', 'Room']) {
  test(`the ${name} menu leaves space for every control`, async ({ page }) => {
    await page.setContent(home(name));
    await page.evaluate(() => document.fonts.ready);
    for (const width of [700, 768, 800, 899, 900, 939, 940, 1024, 1179, 1180]) {
      await page.setViewportSize({ width, height: 800 });
      const gaps = await page.evaluate(() => {
        const controls = document.querySelectorAll('.logo, nav, button, .bell, summary');
        const boxes = Array.from(controls, (el) => el.getBoundingClientRect());
        return boxes.map((box, i) => box.left - (boxes[i - 1]?.right ?? 0));
      });
      expect(Math.min(...gaps), `${width}px`).toBeGreaterThan(0);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    }
  });
}
