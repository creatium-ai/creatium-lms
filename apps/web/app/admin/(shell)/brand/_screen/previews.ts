import type { LearnerThemeId } from '@open-lms/contracts';
import type { Zone } from './preview-colors';
import atlasBoxes from './previews/atlas.json';
import atlas from './previews/atlas.webp';
import paperBoxes from './previews/paper.json';
import paper from './previews/paper.webp';
import studioBoxes from './previews/studio.json';
import studio from './previews/studio.webp';

/** Of every sample picture. */
export const SIZE = { width: 960, height: 600 } as const;

/** Left, top, width, height and corner. */
type Box = readonly number[];
const boxOf = ([x = 0, y = 0, width = 0, height = 0, r = 0]: Box): string => {
  const [across, down] = [width - 2 * r, height - 2 * r];
  const turn = (dx: number, dy: number) => `a${r} ${r} 0 0 1 ${dx} ${dy}`;
  return `M${x + r} ${y}h${across}${turn(r, r)}v${down}${turn(-r, r)}h${-across}${turn(-r, -r)}v${-down}${turn(r, -r)}z`;
};
const pathOf = (boxes: readonly Box[]): string => boxes.map(boxOf).join('');

/** A photo has a light of its own, as on the learner pages. */
export type PreviewZone = Zone | 'photo';
interface PreviewPicture {
  src: string;
  /** Where it takes the company's colors, as SVG paths. A later one lies on those before it. */
  zones: readonly { zone: PreviewZone; path: string }[];
}

/** What the script that takes the pictures measured in each: see docs/learner-themes.md. */
type Boxes = Readonly<Record<'photo' | 'main' | 'gold' | 'glass', readonly Box[]>>;

/** Of a dark theme only the glass takes a color. A light one takes it everywhere. */
function pictureOf({ src }: { src: string }, boxes: Boxes): PreviewPicture {
  const { photo, main, gold, glass } = boxes;
  if (glass.length > 0) {
    return { src, zones: [{ zone: 'glass', path: pathOf(glass) }] };
  }
  const all: Box = [0, 0, SIZE.width, SIZE.height];
  return {
    src,
    zones: [
      { zone: 'page', path: pathOf([all, ...photo]) },
      { zone: 'photo', path: pathOf(photo) },
      { zone: 'main', path: pathOf(main) },
      { zone: 'gold', path: pathOf(gold) },
    ],
  };
}

/** Each theme's own home, with sample courses. */
export const PREVIEWS: Readonly<Record<LearnerThemeId, PreviewPicture>> = {
  paper: pictureOf(paper, paperBoxes),
  studio: pictureOf(studio, studioBoxes),
  atlas: pictureOf(atlas, atlasBoxes),
};
