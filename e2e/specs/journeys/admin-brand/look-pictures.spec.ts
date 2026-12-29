import type { Locator } from '@playwright/test';
import { expect, test } from '../../../fixtures/learner';
import { setColor } from '../../../helpers/brand';
import { noMockApi } from '../../../helpers/mock-api';
import { distance, dotsOf } from '../../../helpers/pixels';
import { openSampleHome, PAGE_SIZE } from '../../../look-previews/sample-home';
import { BrandPage } from '../../../pages/brand-page';

test.skip(noMockApi, 'signs in through the mock API');
test.skip(({ isMobile }) => isMobile, 'the pictures are of a laptop');
test.use({ viewport: PAGE_SIZE, reducedMotion: 'reduce' });

const LOOKS = [
  { name: 'Paper', theme: 'paper' },
  { name: 'Room', theme: 'studio' },
  { name: 'Atlas', theme: 'atlas' },
] as const;
const OWN = { mainColor: '#7A1F2B', accentColor: '#D9A73E' };
const DOTS = [48, 30] as const;
/** How far a dot may be off, and how many of a hundred dots may be further off than that. */
const NEAR = 6;
const FEW = 8;

/** Shows the small picture over the whole page, so it can be compared with a page. */
const asLargeAsPage = (picture: Locator): Promise<void> =>
  picture.evaluate((svg) => {
    const large = svg.cloneNode(true) as SVGElement;
    large.style.cssText = 'position: fixed; inset: 0; z-index: 9999; width: 100vw; height: 100vh';
    document.body.append(large);
  });

for (const [theme, accentColor, fill] of [
  ['atlas', '#707070', 'rgb(112, 112, 112)'],
  ['studio', '#777777', 'rgb(119, 119, 119)'],
] as const) {
  test(`Continue keeps its solid fill on hover in ${theme}`, async ({
    page,
    request,
    signInAs,
  }) => {
    const look = { mainColor: '#000000', accentColor };
    await openSampleHome({ page, request, signInAs, theme, look });
    if (theme === 'studio') {
      await page.goto('/courses');
    }
    const active = page.getByRole('region', { name: 'Active course' });
    const link = active.getByRole('link', { name: /^Continue / });
    await expect(link).toHaveCSS('background-color', fill);
    await link.hover();
    await expect(link).toHaveCSS('background-color', fill);
  });
}

for (const { name, theme } of LOOKS) {
  for (const look of [undefined, OWN]) {
    const colors = look ? 'a color of their own' : 'the standard colors';
    // Red after a change of a home? Take the pictures again: see docs/learner-themes.md.
    test(`the picture of ${name} is the home learners get, in ${colors}`, async ({
      page,
      request,
      signInAs,
    }) => {
      test.slow();
      const brand = new BrandPage(page);
      await signInAs('it-admin');
      await brand.open();
      if (look) {
        await setColor(page, look.mainColor);
      }
      await asLargeAsPage(brand.tile(name).locator('> svg'));
      const shown = await dotsOf(page, await page.screenshot(), ...DOTS);

      await openSampleHome({ page, request, signInAs, theme, look });
      const home = await dotsOf(page, await page.screenshot(), ...DOTS);
      const off = home.filter((dot, at) => distance(dot, shown[at] ?? [0, 0, 0]) > NEAR);
      expect((off.length / home.length) * 100).toBeLessThanOrEqual(FEW);
    });
  }
}
