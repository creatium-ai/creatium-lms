import { createMakerTheme } from '@open-lms/maker-ui';
import { describe, expect, it } from 'vitest';
import { ADMIN_LOOK } from '..';

type Rules = Record<string, unknown>;
const theme = createMakerTheme(ADMIN_LOOK as object);
const partOf = (part: 'shell' | 'shellMain'): Rules =>
  (theme.maker.skin?.[part]?.(theme, {}) ?? {}) as Rules;
const SMALL = '@media (max-width:759.95px), (max-height:499.95px)';
const LARGE = '@media (min-width:760px) and (min-height:500px)';
const HIDDEN = { '& > :not(main, a, style)': { display: 'none' } };

describe('the menu before the window is measured', () => {
  it.each([
    { menu: 'rail', where: SMALL, seen: 'a small window' },
    { menu: 'phone', where: LARGE, seen: 'a large window' },
  ])('leaves out the $menu that was guessed for $seen', ({ menu, where }) => {
    expect(partOf('shell')[where]).toEqual({
      [`&[data-layout="${menu}"]`]: expect.objectContaining(HIDDEN),
    });
  });

  it.each([
    { menu: 'rail', where: SMALL },
    { menu: 'phone', where: LARGE },
  ])('gives the page the room of the right one ($menu)', ({ menu, where }) => {
    const rules = Object.entries(partOf('shellMain')[where] as Rules);
    expect(rules).toEqual([
      [
        `[data-layout="${menu}"]:not([data-chrome="none"]) > &`,
        expect.objectContaining({ padding: expect.any(String) }),
      ],
    ]);
  });
});
