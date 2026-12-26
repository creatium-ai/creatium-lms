import type { BrandLook } from '@open-lms/contracts';
import { hexToRgb } from '@open-lms/maker-ui';
import { roomStyle } from '../../../../(learner)/_themes/studio/room-style';
import { learnerStyle } from '../../../../_brand/learner-colors';
import { solve } from './solve';

/** What an SVG `feColorMatrix` takes: rows of five for red, green, blue and what is seen. */
export type Matrix = readonly number[];

/** The parts of a sample picture. Each has few colors, and takes the company's in its own way. */
export type Zone = 'page' | 'card' | 'main' | 'gold' | 'glass';

const [WHITE, BLACK] = ['#FFFFFF', '#000000'] as const;
/** The learner pages' own colors, in which the pictures were taken. */
const [TEAL, LIGHT_TEAL, GOLD, CREAM] = ['#10454B', '#1C6469', '#F3D084', '#F8EBD0'] as const;

/** Four colors of a zone, each with what takes its place: its own name here, or itself. */
type Anchors = readonly [string, string?][];
const ANCHORS: Readonly<Record<Exclude<Zone, 'glass'>, Anchors>> = {
  page: [[WHITE], [BLACK], [GOLD], [TEAL, '--teal']],
  card: [[WHITE], [BLACK], [TEAL, '--teal'], [CREAM, '--surface']],
  main: [[WHITE], [TEAL, '--teal'], [LIGHT_TEAL, '--teal-mid'], [GOLD, '--gold-on-teal']],
  gold: [[WHITE], [BLACK], [TEAL, '--teal'], [GOLD, '--gold-soft']],
};

/** The Room's own dark glass, and how much of its panel that is. */
const GLASS = [10, 8, 7] as const;
const GLASS_SHARE = 0.8;

/** On the page only what has teal in it is drawn again: paper is too large to be a shade off. */
const TEAL_COVERS_FROM = 1 / 4;
const NO_TEAL = 0.05;

const partsOf = (hex: string): number[] => hexToRgb(hex).map((part) => part / 255);

/**
 * Red, green and blue of the one matrix that takes four colors to four others, and with them all
 * colors between them.
 */
function matrixFrom(pairs: readonly (readonly [from: string, to: string])[]): number[] {
  const from = pairs.map(([color]) => [...partsOf(color), 1]);
  const rows = [0, 1, 2].map((channel) => {
    const to = pairs.map(([, color]) => partsOf(color)[channel] ?? 0);
    const [r = 0, g = 0, b = 0, fixed = 0] = solve(from, to);
    return [r, g, b, 0, fixed];
  });
  return rows.flat();
}

const ALL_SEEN = [0, 0, 0, 1, 0];

/** How much of a color is seen: none without teal, and all from a part of it on, for soft edges. */
function seenWithTeal(anchors: Anchors): number[] {
  const from = anchors.map(([color]) => [...partsOf(color), 1]);
  const [r = 0, g = 0, b = 0, fixed = 0] = solve(
    from,
    anchors.map(([color]) => (color === TEAL ? 1 / TEAL_COVERS_FROM : 0)),
  );
  return [r, g, b, 0, fixed - NO_TEAL / TEAL_COVERS_FROM];
}

/** More or less light in all of a zone, as another color of glass before it gives. */
function matrixOfGlass(look: BrandLook): Matrix | null {
  const tint = roomStyle(look)['--tint'];
  if (tint === undefined) {
    return null;
  }
  const [r = 0, g = 0, b = 0] = tint
    .split(' ')
    .map((part, at) => ((Number(part) - (GLASS[at] ?? 0)) * GLASS_SHARE) / 255);
  return [1, 0, 0, 0, r, 0, 1, 0, 0, g, 0, 0, 1, 0, b, 0, 0, 0, 1, 0];
}

/**
 * How a zone of a sample picture takes a company's colors, by the rules of the learner pages
 * themselves. Nothing for the standard look, which the pictures show.
 */
export function recolorFor(zone: Zone, look: BrandLook): Matrix | null {
  if (zone === 'glass') {
    return matrixOfGlass(look);
  }
  const style = learnerStyle(look);
  if (!('--teal' in style)) {
    return null;
  }
  const anchors = ANCHORS[zone];
  const colors = matrixFrom(
    anchors.map(([color, name]) => [color, (name && style[name]) || color]),
  );
  return [...colors, ...(zone === 'page' ? seenWithTeal(anchors) : ALL_SEEN)];
}
