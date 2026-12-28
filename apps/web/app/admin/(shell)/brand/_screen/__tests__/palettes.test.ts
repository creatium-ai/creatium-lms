// @vitest-environment node
import { contrastRatio } from '@open-lms/maker-ui/colors';
import { describe, it, expect } from 'vitest';
import { roomStyle } from '../../../../../(learner)/_themes/studio/room-style';
import { learnerStyle } from '../../../../../_brand/learner-colors';
import { drawnLook, paletteOf } from '../../../../../_brand/palette';
import { PALETTES, withSecond, previewLook } from '../palettes';

const looks = [
  ...PALETTES,
  { name: 'Bright yellow', look: { mainColor: '#443584', accentColor: '#FFFF00' } },
];
function readable(words: string, ground: string) {
  expect(contrastRatio(words, ground), words + ' on ' + ground).toBeGreaterThanOrEqual(4.5);
}
function checkPaper(style: Record<string, string>) {
  const teal = style['--teal'] ?? '#10454B';
  const paper = style['--paper'] ?? '#FEFBF6';
  readable(teal, paper);
  readable(style['--number'] ?? '#7E5F2C', paper);
  const onTeal = style['--on-teal'] ?? '#FFFFFF';
  readable(onTeal, teal);
  readable(onTeal, style['--teal-mid'] ?? '#1C6469');
  readable(style['--on-gold'] ?? teal, style['--gold'] ?? '#E2BC6A');
  readable(style['--on-gold-on-teal'] ?? teal, style['--gold-on-teal'] ?? '#F3D084');
}
describe.each(looks)('$name', ({ look }) => {
  it.each(['Paper', 'Atlas', 'Room'])('has readable words on %s', (theme) => {
    const palette = paletteOf(look);
    readable(palette.accent, palette.page);
    readable(palette.onAction, palette.action);
    const dark = theme === 'Room';
    const style = dark ? roomStyle(look) : learnerStyle(look);
    for (const word of ['--lesson-main', '--lesson-accent']) {
      for (const ground of ['--lesson-main-ground', '--lesson-accent-ground']) {
        if (style[word] && style[ground]) {
          readable(style[word], style[ground]);
        }
      }
    }
    if (dark) {
      readable(style['--on-solid'] ?? '#1A1817', style['--solid'] ?? '#FFFFFF');
      return;
    }
    // Both light themes use the Paper frame and these CSS defaults.
    checkPaper(style);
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
