import type { Page } from '@playwright/test';
import { fileURLToPath } from 'node:url';
import { readFile, writeFile } from 'node:fs/promises';
import { test, expect } from '../fixtures/test';
import { expectSaved, pickLogo, publishBrand, setColor } from '../helpers/brand';
import { pickFile } from '../helpers/files';
import { capture } from './capture';
import { api, layouts, palettes } from './matrix';

for (const [index, [label, color]] of palettes.entries()) {
  for (const [skin, id] of layouts) {
    test(label + ' / ' + skin, async ({ page, request, signInAs }, info) => {
      const custom = label !== 'Default';
      const radio = (name: string) => page.getByRole('radio', { name, exact: true });
      expect((await request.post(api + '/new-case')).ok()).toBe(true);
      await signInAs('it-admin');
      await page.goto('/admin/brand');
      await expect(radio('Paper')).toBeChecked();
      if (skin !== 'Paper') {
        await radio(skin).click();
      }
      if (custom) {
        await customize(page, color, index);
      }
      if (custom) {
        await publishBrand(page);
      } else if (skin !== 'Paper') {
        await expectSaved(page, 'theme');
      }
      const state = await (await request.get(api + '/saved')).json();
      expect(state).toEqual({
        color: custom ? color : null,
        theme: skin === 'Paper' ? null : id,
        isolated: true,
      });
      await page.reload();
      await expect(radio(skin)).toBeChecked();
      if (custom) {
        await expect(
          page.getByRole('button', { name: new RegExp('Main color, ' + color, 'i') }),
        ).toBeVisible();
      }
      const snap = (name: string) => capture(page, info, name, custom);
      const screens = [await snap('brand')];
      await page.goto('/admin');
      await expect(page.getByRole('main')).toBeVisible();
      screens.push(await snap('admin'));
      await signInAs('modules-learner');
      await page.goto('/learner');
      await expect(page.getByText('Sales onboarding', { exact: true }).first()).toBeVisible();
      await assertLayout(page, skin);
      for (const [width, height] of [
        [1440, 980],
        [390, 844],
        [768, 1024],
      ]) {
        await page.setViewportSize({ width, height });
        screens.push(await snap('learner' + width));
      }
      await page.goto('/courses');
      await expect(page.locator('[data-menu]').first()).toBeVisible();
      screens.push(await snap('courses'));
      await writeFile(
        info.outputPath('result.json'),
        JSON.stringify({ label, skin, color, screens }),
      );
    });
  }
}

async function assertLayout(page: Page, skin: string) {
  if (skin === 'Atlas') {
    await expect(page.getByRole('list', { name: 'Your courses' })).toBeVisible();
  }
  if (skin === 'Paper') {
    await expect(page.getByRole('region', { name: 'Active course' })).toHaveAttribute(
      'data-state',
      /.+/,
    );
  }
  if (skin === 'Room') {
    await expect(page.locator('ul[data-list][aria-label="Your courses"]')).toBeVisible();
  }
}

async function customize(page: Page, color: string, index: number) {
  await setColor(page, color);
  await pickLogo(page, { width: [60, 128, 188, 96, 230][index % 5], height: 60, color });
  const photos = ['dusk', 'lib', 'terrace', 'gaze', 'paper'];
  for (const [offset, slot] of ['Background', 'Admin home'].entries()) {
    const photo = photos[(index + offset) % photos.length];
    const path = fileURLToPath(
      new URL('../../apps/web/public/assets/site/img/' + photo + '.webp', import.meta.url),
    );
    await pickFile(
      page.locator('input[type=file][aria-label="Change ' + slot + '"]'),
      { name: photo + '.webp', mimeType: 'image/webp', buffer: await readFile(path) },
      page.getByRole('button', { name: 'Change ' + slot }).locator('img[src^="data:"]'),
    );
  }
}
