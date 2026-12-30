// @vitest-environment node
import type { BrandLook } from '@open-lms/contracts';
import {
  contrastRatio,
  createMakerTheme,
  hexToRgb,
  makerThemeOptions,
  rgbToHex,
} from '@open-lms/maker-ui';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { maker } from '../../admin/_look/tokens';
import { readable, toHex, toHsl, wordsOn } from '../color';
import { learnerStyle } from '../learner-colors';
import { COMPANY_VEIL, paletteOf, STANDARD_LOOK } from '../palette';
import { recolor } from '../recolor';

/** Brands an organisation might bring, the hard ones too: very pale, very dark, no hue at all. */
const PAIRS = [
  ['#10515A', '#D9A73E'],
  ['#7A1F2B', '#C2410C'],
  ['#FFE600', '#FFF59D'],
  ['#000000', '#000000'],
  ['#FFFFFF', '#FFFFFF'],
  ['#00AEEF', '#EC008C'],
  ['#808080', '#777777'],
  // Only a main color was chosen: the gold is ours.
  ['#1F4FD8', '#D9A73E'],
  ['#FFE600', '#D9A73E'],
  ['#1A1B1E', '#D9A73E'],
] as const;
const own = ([mainColor, accentColor]: readonly [string, string]): BrandLook => ({
  mainColor,
  accentColor,
});
const themed = (look: BrandLook) =>
  createMakerTheme(...((recolor(makerThemeOptions(), look) ?? []) as object[]));
const LOOKS = PAIRS.map(own);
/** The learner frame's own words and layer of paper, as in its `shell.module.css`. */
const learnerFrame = readFileSync(
  join(__dirname, '../../(learner)/_themes/paper/shell.module.css'),
  'utf8',
);
const inFrame = (pattern: RegExp): string => pattern.exec(learnerFrame)?.[1] ?? '';
const LEARNER_INK = inFrame(/--ink: (#\w+)/);
const LEARNER_SOFT_INK = inFrame(/--ink-soft: (#\w+)/);
const VEIL = Number(inFrame(/--veil: color-mix\(in srgb, var\(--paper\) (\d+)%/)) / 100;

/** `color` lying over `page` as light, as the admin page's ground has it. */
function lit(page: string, color: string, share: number): string {
  const [over, under] = [hexToRgb(color), hexToRgb(page)];
  const mix = (at: 0 | 1 | 2): number => Math.round(over[at] * share + under[at] * (1 - share));
  return rgbToHex([mix(0), mix(1), mix(2)]);
}

describe('colors', () => {
  it.each(['#10515A', '#D9A73E', '#FFFFFF', '#000000', '#7A1F2B'])('%s survives a trip', (hex) => {
    expect(toHex(toHsl(hex))).toBe(hex);
  });

  it('changes a color only when it does not read', () => {
    expect(readable('#10515A', '#FFFFFF')).toBe('#10515A');
    expect(contrastRatio(readable('#FFE600', '#FFFFFF'), '#FFFFFF')).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(readable('#101010', '#0F1A1C'), '#0F1A1C')).toBeGreaterThanOrEqual(4.5);
  });

  it('finds words for any button', () => {
    for (const fill of PAIRS.flat()) {
      expect(contrastRatio(wordsOn(fill), fill)).toBeGreaterThanOrEqual(4.5);
    }
  });
});

describe('a look', () => {
  it('leaves the standard look alone', () => {
    expect(recolor(makerThemeOptions(), STANDARD_LOOK)).toBeNull();
    expect(learnerStyle(null)).toEqual({});
    expect(learnerStyle(STANDARD_LOOK)).toEqual({});
  });

  it('shades the page behind a window in its own color, as strongly as before', () => {
    const admin = { maker: { surface: { scrim: maker.surface.scrim } } };
    const [painted] = recolor(admin, own(['#7A1F2B', '#C2410C'])) as [typeof admin];
    const [red, green, blue, strength] = painted.maker.surface.scrim.match(/[\d.]+/g)!.map(Number);
    const { h } = toHsl(rgbToHex([red!, green!, blue!]));
    expect(Math.abs(h - toHsl('#7A1F2B').h)).toBeLessThan(2);
    expect(strength).toBe(0.36);
  });

  it.each(LOOKS)('$mainColor $accentColor reads well everywhere', (look) => {
    const { maker } = themed(look);
    const { text, surface, scale, rail, additive } = maker;
    const small = paletteOf(look).accent;
    const pairs = [
      [text.primary, surface.page],
      [small, surface.page],
      [text.primary, surface.card],
      [text.secondary, surface.page],
      [text.secondary, surface.card],
      [text.onAction, surface.action],
      [scale.teal['400'], surface.page],
      [scale.teal['700'], surface.page],
      [scale.teal['800'], surface.page],
      [scale.ink['700'], surface.page],
      [scale.gold['800'], scale.gold['100']],
      [additive.card.iconTile.ink, surface.page],
      [additive.shell.onRail, rail.bg],
      [additive.shell.onRail, additive.shell.rail.barTop],
      [additive.shell.onRail, additive.shell.rail.barBottom],
    ] as const;
    for (const [words, ground] of pairs) {
      expect(contrastRatio(words, ground), `${words} on ${ground}`).toBeGreaterThanOrEqual(4.5);
    }
  });

  it.each(LOOKS)(
    '$mainColor $accentColor reads well where the light on the page is strongest',
    (look) => {
      const { text, surface, scale } = themed(look).maker;
      const [teal, gold] = [scale.teal['300'], scale.gold['400']];
      const grounds = [
        lit(surface.page, teal, 0.12),
        // The middle of the gold light, with what reaches it of the two others.
        lit(lit(surface.page, gold, 0.13), teal, 0.06),
      ];
      for (const ground of grounds) {
        for (const words of [
          text.primary,
          text.secondary,
          paletteOf(look).accent,
          scale.teal['700'],
        ]) {
          expect(contrastRatio(words, ground), `${words} on ${ground}`).toBeGreaterThanOrEqual(4.5);
        }
      }
    },
  );

  it('has nothing of our gold when a company chose only a main color', () => {
    const blue = own(['#1F4FD8', '#D9A73E']);
    const { page, line, accent } = paletteOf(blue);
    const { '--gold': gold, '--cream': cream } = learnerStyle(blue);
    for (const color of [page, line, accent, gold, cream]) {
      expect(Math.abs(toHsl(color!).h - toHsl('#1F4FD8').h), color).toBeLessThan(6);
    }
    // Seen beside the main color and on it.
    const {
      '--gold-on-teal': pale,
      '--ring-on-teal': ring,
      '--teal-mid': mid,
    } = learnerStyle(blue);
    expect(contrastRatio(gold!, '#1F4FD8')).toBeGreaterThan(2);
    expect(contrastRatio(pale!, mid!)).toBeGreaterThan(4);
    expect(ring).toBe(pale);
    const { page: gray } = paletteOf(own(['#1A1B1E', '#D9A73E']));
    expect(toHsl(gray).s).toBeLessThan(0.1);
  });

  it.each([
    ['#7B2CBF', '#000000', '#FFFFFF', '#FFFFFF'],
    ['#B3202E', '#1B1B22', '#FFFFFF', '#FFFFFF'],
    ['#2563C9', '#F2B01E', undefined, undefined],
    ['#1F7A5C', '#C9D645', undefined, undefined],
    ['#1070D8', '#161618', undefined, '#FFFFFF'],
  ])('on a card in %s with %s: a gray button is white, %s, and a gray ring, %s', (...row) => {
    const [main, accent, white, ring] = row;
    const style = learnerStyle(own([main, accent]));
    expect(style['--go-on-teal']).toBe(white);
    expect(style['--done-on-teal']).toBe(ring);
    const button = white ?? style['--gold-on-teal']!;
    const words = style['--on-go-on-teal'] ?? style['--on-gold-on-teal']!;
    expect(contrastRatio(button, style['--teal-mid']!)).toBeGreaterThanOrEqual(3);
    expect(contrastRatio(words, button)).toBeGreaterThanOrEqual(4.5);
  });

  it('gives the menu and buttons the main color, darkened only when it is too pale', () => {
    const { rail, action } = paletteOf(own(['#7A1F2B', '#C2410C']));
    expect([rail, action]).toEqual(['#7A1F2B', '#7A1F2B']);
    const pale = paletteOf(own(['#FFE600', '#FFF59D']));
    expect(contrastRatio(pale.action, pale.page)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio('#FFFFFF', pale.rail)).toBeGreaterThanOrEqual(7);
  });

  // The first is the standard look, which leaves the theme's own colors.
  it.each(LOOKS.slice(1))('$mainColor $accentColor reads well on the learner screens', (look) => {
    const at = (name: string): string => learnerStyle(look)[name] ?? '';
    const paper = at('--paper');
    for (const [words, ground] of [
      [at('--on-teal'), at('--teal')],
      [at('--on-teal'), at('--teal-mid')],
      [at('--on-gold'), at('--gold')],
      [at('--on-gold'), at('--gold-soft')],
      [at('--on-gold-on-teal'), at('--gold-on-teal')],
      [at('--teal'), paper],
      [at('--teal'), at('--cream')],
      [at('--teal-mid'), paper],
      [at('--teal-mid'), at('--cream')],
      [at('--number'), paper],
      [at('--number'), at('--cream')],
      [at('--teal'), at('--surface')],
      [at('--number'), at('--surface')],
      [at('--teal'), at('--hover')],
      [at('--number'), at('--hover')],
      [LEARNER_INK, at('--hover')],
      [LEARNER_SOFT_INK, at('--hover')],
      [LEARNER_INK, at('--surface')],
      [LEARNER_SOFT_INK, at('--surface')],
      [LEARNER_INK, paper],
      [LEARNER_SOFT_INK, paper],
      // Also over a picture of the organization's own, black or white, under its layer of paper.
      [LEARNER_INK, lit('#000000', paper, VEIL)],
      [LEARNER_SOFT_INK, lit('#000000', paper, VEIL)],
      [at('--teal'), lit('#000000', paper, VEIL)],
      [LEARNER_SOFT_INK, lit('#FFFFFF', paper, VEIL)],
    ] as const) {
      expect(contrastRatio(words, ground), `${words} on ${ground}`).toBeGreaterThanOrEqual(4.5);
    }
    // A large card has only a trace of the color.
    expect(contrastRatio('#FFFFFF', at('--surface'))).toBeLessThan(1.06);
    // Seen under the pointer.
    expect(contrastRatio(at('--hover'), at('--surface'))).toBeGreaterThan(1.02);
    expect(at('--surface-hover')).toBe(at('--hover'));
    // Shapes without words: a button on a teal card, and a progress bar on paper.
    expect(contrastRatio(at('--gold-on-teal'), at('--teal-mid'))).toBeGreaterThanOrEqual(2.9);
    expect(contrastRatio(at('--gold'), paper)).toBeGreaterThanOrEqual(1.5);
  });

  it.each(LOOKS.slice(1))('keeps the page light over a black photo for $mainColor', (look) => {
    const { text } = themed(look).maker;
    const style = learnerStyle(look);
    expect(style['--veil']).toBe(COMPANY_VEIL);
    expect(style['--white']).toBe('#FFFFFF');
    const paper = lit('#000000', '#FFFFFF', 0.86);
    for (const words of [text.primary, text.secondary, LEARNER_INK, LEARNER_SOFT_INK]) {
      expect(contrastRatio(words, paper), `${words} on ${paper}`).toBeGreaterThanOrEqual(4.5);
    }
    const rgb = hexToRgb(style['--surface']!);
    expect(Math.max(...rgb) - Math.min(...rgb)).toBeLessThanOrEqual(2);
  });

  it('gives learners the main color for teal, and the accent for gold', () => {
    const style = learnerStyle(own(['#10445A', '#E9A13B']));
    expect(style['--teal']).toBe('#10445A');
    expect(style['--gold']).toBe('#E9A13B');
    // Too dark to be seen on teal, so only there it gets another shade.
    const dark = learnerStyle(own([STANDARD_LOOK.mainColor, '#C2410C']));
    expect(dark['--gold']).toBe('#C2410C');
    expect(dark['--gold-on-teal']).not.toBe('#C2410C');
  });
});
