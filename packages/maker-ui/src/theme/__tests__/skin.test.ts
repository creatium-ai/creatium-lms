import { describe, expect, it, vi } from 'vitest';
import { skin, skinSx } from '../../components/internal/skin';
import { createMakerTheme } from '../createMakerTheme';

describe("an app's own look", () => {
  it('changes nothing in a theme without one', () => {
    const theme = createMakerTheme();
    expect(skin('button')({ theme })).toEqual({});
    expect(skinSx(theme, 'button')).toEqual({});
  });

  it('gives a part its styles, made from the theme and the style props', () => {
    const button = vi.fn(() => ({ borderRadius: 999 }));
    const theme = createMakerTheme({ maker: { skin: { button } } } as object);
    const props = { theme, variant: 'primary' };
    expect(skin('button')(props)).toEqual({ borderRadius: 999 });
    expect(button).toHaveBeenCalledWith(theme, expect.objectContaining({ variant: 'primary' }));
    expect(skin('dialog')({ theme })).toEqual({});
  });
});
