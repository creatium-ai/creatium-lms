import { createMakerTheme, type MakerSkin } from '@open-lms/maker-ui';
import { describe, expect, it } from 'vitest';
import { ADMIN_LOOK } from '..';

type Rules = Record<string, unknown>;
const theme = createMakerTheme(ADMIN_LOOK as object);
const partOf = (part: keyof MakerSkin, props: object = {}): Rules =>
  (theme.maker.skin?.[part]?.(theme, props) ?? {}) as Rules;

describe('the shapes of the admin', () => {
  it.each([
    ['sm', 8],
    ['md', 10],
    ['lg', 12],
  ])('draws a %s button with a corner of %d', (size, corner) => {
    expect(partOf('button', { variant: 'primary', size }).borderRadius).toBe(corner);
  });

  it('keeps tabs, filters and tags round', () => {
    for (const part of ['tabs', 'toggleOption', 'lozenge'] as const) {
      expect(partOf(part).borderRadius, part).toBe(999);
    }
  });

  it('draws a card as clear white glass with a bright edge', () => {
    const { surface, edge } = theme.maker.additive.card;
    expect(surface).toContain('rgba(255, 255, 255, 0.72)');
    expect(edge).toBe('rgba(255, 255, 255, 0.8)');
    expect(partOf('mediaCard')).toMatchObject({ background: surface, borderColor: edge });
  });
});
