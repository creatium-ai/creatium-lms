import { createMakerTheme, type MakerSkin } from '@open-lms/maker-ui';
import { describe, expect, it } from 'vitest';
import { ADMIN_LOOK } from '..';

const theme = createMakerTheme(ADMIN_LOOK as object);
const partOf = (part: keyof MakerSkin, props: Record<string, unknown> = {}): object =>
  theme.maker.skin?.[part]?.(theme, props) ?? {};

const sizes = Object.entries(theme.typography).flatMap(([name, style]) => {
  const size = Number.parseFloat(String((style as { fontSize?: unknown } | null)?.fontSize));
  return Number.isNaN(size) ? [] : [[name, size] as const];
});

describe('the sizes of the admin', () => {
  it('has no words under 13px', () => {
    expect(sizes.length).toBeGreaterThan(20);
    expect(sizes.filter(([, size]) => size < 13)).toEqual([]);
    expect(theme.maker.additive.shell.railLabel.fontSize).toBe(13);
  });

  it('draws running text at 16px', () => {
    expect(theme.typography.body.fontSize).toBe('16px');
  });

  it.each([
    ['sm', 34, 8],
    ['md', 40, 10],
    ['lg', 48, 12],
  ])('draws a %s button %dpx high with a corner of %dpx', (size, height, borderRadius) => {
    expect(partOf('button', { variant: 'primary', size })).toMatchObject({ height, borderRadius });
  });

  it('uses the same corners on tabs and filters while keeping status labels round', () => {
    for (const part of ['tabs', 'tab', 'toggleOption', 'field', 'select'] as const) {
      expect(partOf(part), part).toMatchObject({ borderRadius: 10 });
    }
    expect(partOf('lozenge')).toMatchObject({ borderRadius: 999 });
  });

  it('keeps the navigation tiles inside the rail and phone bar', () => {
    for (const part of ['rail', 'phoneTabs'] as const) {
      expect(partOf(part), part).toMatchObject({ borderRadius: 12 });
    }
    for (const part of ['navLink', 'navTile'] as const) {
      expect(partOf(part), part).toMatchObject({ borderRadius: 8 });
    }
  });
});
