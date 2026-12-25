import AxeBuilder from '@axe-core/playwright';
import { expect, type Page, type TestInfo } from '@playwright/test';
import { expectNoHorizontalOverflow } from '../helpers/layout';

export async function capture(page: Page, info: TestInfo, name: string, custom: boolean) {
  if (name.startsWith('learner') || name === 'courses') {
    const menu = page.locator('[data-menu]').first();
    const photo = await menu.evaluate((el) => getComputedStyle(el, '::before').backgroundImage);
    expect(photo.includes('/me/background')).toBe(custom);
    await expect(page.locator('img[src*="/me/logo"]').first()).toHaveCount(custom ? 1 : 0);
  }
  await page.evaluate(async () => {
    await document.fonts.ready;
    await Promise.allSettled([...document.images].map((img) => img.decode()));
  });
  const broken = await page.evaluate(
    () => [...document.images].filter((img) => img.clientWidth && !img.naturalWidth).length,
  );
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  const { passes, incomplete, violations } = await new AxeBuilder({ page })
    .withRules(['color-contrast'])
    .analyze();
  await page.screenshot({
    path: info.outputPath(name + '.png'),
    fullPage: true,
    animations: 'disabled',
    caret: 'hide',
  });
  await info.attach(name, { path: info.outputPath(name + '.png'), contentType: 'image/png' });
  await expectNoHorizontalOverflow(page);
  expect(broken).toBe(0);
  expect
    .soft(violations.flatMap((v) => v.nodes.map((n) => [n.target, n.failureSummary])))
    .toEqual([]);
  return {
    name,
    broken,
    overflow,
    checked: passes.flatMap((v) => v.nodes).length,
    manual: incomplete.flatMap((v) => v.nodes).length,
    fail: violations.flatMap((v) => v.nodes).length,
  };
}
