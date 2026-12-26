import { contrastRatio, createMakerTheme } from '@open-lms/maker-ui';
import { describe, expect, it } from 'vitest';
import { ADMIN_LOOK } from '..';

type Rules = Record<string, unknown>;
const theme = createMakerTheme(ADMIN_LOOK as object);
const partOf = (part: 'shell' | 'topbar' | 'shellMain'): Rules =>
  (theme.maker.skin?.[part]?.(theme, {}) ?? {}) as Rules;

/** The height of the logo's tile in the bar, where it stands in the middle. */
const LOGO = 40;

describe('the bar at the top of a phone', () => {
  const bar = partOf('topbar')['&[data-layout="phone"]'] as Rules;

  it('fades only under the logo, so no button of the page sticks out from behind it', () => {
    const [, fade] = / calc\(100% - (\d+)px\), /.exec(String(bar.background)) ?? [];
    const underLogo = (theme.maker.additive.shell.phoneBarHeight - LOGO) / 2;
    expect(Number(fade)).toBeLessThanOrEqual(underLogo);
  });

  it('has a menu button that can be seen on it, as a phone on its side shows', () => {
    const button = bar['& > button'] as Rules;
    expect(button.color).toBe('inherit');
    const { page } = theme.maker.surface;
    expect(contrastRatio(String(bar.color), page)).toBeGreaterThanOrEqual(4.5);
    const ring = (button['&:focus-visible'] as Rules).outlineColor;
    expect(contrastRatio(String(ring), page)).toBeGreaterThanOrEqual(3);
  });
});

describe('the page of a phone', () => {
  it('leaves a focused control clear of both bars, and nothing where there are none', () => {
    const main = partOf('shellMain');
    const rules = main['[data-layout="phone"]:not([data-chrome="none"]) > &'] as Rules;
    const [room] = Object.values(rules) as Record<string, number | string>[];
    // The fixed part of the room. The phone's own safe area comes on top of it.
    const [, fixed] = /^calc\((\d+)px \+ max\(14px, /.exec(String(room?.scrollMarginBottom)) ?? [];
    expect(Number(fixed)).toBeGreaterThanOrEqual(92);
    const [, window] =
      Object.entries(partOf('shell')).find(([at]) => at.startsWith('html:has(')) ?? [];
    expect((window as Rules).scrollPaddingTop).toMatch(/^calc\(56px \+ /);
  });
});
