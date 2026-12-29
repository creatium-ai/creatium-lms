// @vitest-environment node
import { contrastRatio } from '@open-lms/maker-ui/colors';
import { describe, it, expect } from 'vitest';
import { roomStyle } from '../../../../../(learner)/_themes/studio/room-style';
import { learnerStyle } from '../../../../../_brand/learner-colors';
import { drawnLook, paletteOf, STANDARD_LOOK } from '../../../../../_brand/palette';
import { PALETTES, withSecond, previewLook } from '../palettes';

const looks = [
  ...PALETTES,
  { name: 'Gray', look: { mainColor: '#000000', accentColor: '#707070' } },
  { name: 'Light gray', look: { mainColor: '#000000', accentColor: '#777777' } },
  { name: 'Bright yellow', look: { mainColor: '#443584', accentColor: '#FFFF00' } },
];
function readable(words?: string, ground?: string) {
  expect(words).toMatch(/^#[0-9a-f]{6}$/i);
  expect(ground).toMatch(/^#[0-9a-f]{6}$/i);
  expect(contrastRatio(words!, ground!), words + ' on ' + ground).toBeGreaterThanOrEqual(4.5);
}
function checkPaper(style: Record<string, string>) {
  readable(style['--teal'], style['--paper']);
  readable(style['--number'], style['--paper']);
  readable(style['--on-teal'], style['--teal']);
  readable(style['--on-teal'], style['--teal-mid']);
  readable(style['--on-gold'], style['--gold']);
  readable(style['--on-gold-on-teal'], style['--gold-on-teal']);
}
describe.each(looks)('$name', ({ look }) => {
  it('has readable words on buttons and labels', () => {
    const palette = paletteOf(look);
    readable(palette.accent, palette.page);
    readable(palette.onAction, palette.action);
  });
  it.each(['Paper and Atlas', 'Room'])('has readable words on %s', (theme) => {
    const dark = theme === 'Room';
    const style = dark ? roomStyle(look) : learnerStyle(look);
    if (look === STANDARD_LOOK) {
      expect(style).toEqual({});
      return;
    }
    for (const word of ['--lesson-main', '--lesson-accent']) {
      for (const ground of ['--lesson-main-ground', '--lesson-accent-ground']) {
        readable(style[word], style[ground]);
      }
    }
    if (dark) {
      readable(style['--on-solid'], style['--solid']);
    } else {
      checkPaper(style);
    }
  });
});
it('only tints legacy gold', () => {
  const mainColor = '#443584';
  expect(drawnLook({ mainColor, accentColor: '#D9A73E' }).accentColor).not.toBe('#D9A73E');
  expect(drawnLook(withSecond(mainColor, '#D9A73E')).accentColor).toBe('#D8A63D');
});

it('distinguishes an explicit gold chosen first from resetting Second while changing Main', () => {
  const mainColor = '#443584';
  const gold = { mainColor: '#10515A', accentColor: '#D9A73E' };
  expect(previewLook(gold, { accentColor: gold.accentColor, mainColor }).accentColor).toBe(
    '#D8A63D',
  );
  expect(previewLook(gold, { accentColor: null, mainColor }).accentColor).toBe('#D9A73E');
});
