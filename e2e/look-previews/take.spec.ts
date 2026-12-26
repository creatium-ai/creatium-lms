import { writeFile } from 'node:fs/promises';
import { LEARNER_THEMES } from '@open-lms/contracts';
import type { Browser } from '@playwright/test';
import { test } from '../fixtures/learner';
import { boxesOf } from './boxes';
import { openSampleHome } from './sample-home';

const FOLDER = new URL('../../apps/web/app/admin/(shell)/brand/_screen/previews/', import.meta.url);
/** As `SIZE` in previews.ts. */
const SIZE = { width: 960, height: 600 } as const;
/** Words are still sharp, and all pictures together stay below 100 kB. */
const QUALITY = 0.82;

/** The browser makes the small picture, so nothing has to be installed for it. */
async function webp(browser: Browser, png: Buffer): Promise<Buffer> {
  const page = await browser.newPage();
  const base64 = await page.evaluate(
    async ([source, { width, height }, quality]) => {
      const image = new Image();
      image.src = `data:image/png;base64,${source}`;
      await image.decode();
      const canvas = Object.assign(document.createElement('canvas'), { width, height });
      const context = canvas.getContext('2d') as CanvasRenderingContext2D;
      context.imageSmoothingQuality = 'high';
      context.drawImage(image, 0, 0, width, height);
      return canvas.toDataURL('image/webp', quality).split(',')[1] ?? '';
    },
    [png.toString('base64'), SIZE, QUALITY] as const,
  );
  await page.close();
  return Buffer.from(base64, 'base64');
}

/** One box on a line, as Prettier writes them. */
function written(parts: Awaited<ReturnType<typeof boxesOf>>): string {
  const lines = Object.entries(parts).map(([part, boxes]) => {
    const all = boxes.map((box) => `[${box.join(', ')}]`);
    const list = all.length > 1 ? `[\n    ${all.join(',\n    ')}\n  ]` : `[${all.join('')}]`;
    return `  "${part}": ${list}`;
  });
  return `{\n${lines.join(',\n')}\n}\n`;
}

for (const theme of LEARNER_THEMES) {
  test(`takes the sample picture of ${theme}`, async ({ browser, page, request, signInAs }) => {
    await openSampleHome({ page, request, signInAs, theme });
    const picture = await webp(browser, await page.screenshot());
    await writeFile(new URL(`${theme}.webp`, FOLDER), picture);
    await writeFile(new URL(`${theme}.json`, FOLDER), written(await boxesOf(page, SIZE.width)));
    console.info(`${theme}.webp: ${picture.length} bytes`);
  });
}
