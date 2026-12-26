import type { LearnerThemeId } from '@open-lms/contracts';
import type { Zone } from './preview-colors';
import atlas from './previews/atlas.webp';
import paper from './previews/paper.webp';
import studio from './previews/studio.webp';

/** Of every sample picture. */
export const SIZE = { width: 960, height: 600 } as const;

type Box = readonly [x: number, y: number, width: number, height: number, radius?: number];
const boxOf = ([x, y, width, height, r = 0]: Box): string => {
  const [across, down] = [width - 2 * r, height - 2 * r];
  const turn = (dx: number, dy: number) => `a${r} ${r} 0 0 1 ${dx} ${dy}`;
  return `M${x + r} ${y}h${across}${turn(r, r)}v${down}${turn(-r, r)}h${-across}${turn(-r, -r)}v${-down}${turn(r, -r)}z`;
};
const boxes = (...all: readonly Box[]): string => all.map(boxOf).join('');
/** All of the picture but its photos: people keep the colors they wear. */
const around = (...photos: readonly Box[]): string =>
  boxes([0, 0, SIZE.width, SIZE.height], ...photos);

interface PreviewPicture {
  src: string;
  /** Where it takes the company's colors, as SVG paths. A later one lies on those before it. */
  zones: readonly { zone: Zone; path: string }[];
}

/** Each theme's own home, with sample courses. */
export const PREVIEWS: Readonly<Record<LearnerThemeId, PreviewPicture>> = {
  paper: {
    src: paper.src,
    zones: [
      { zone: 'page', path: around([80, 87, 280, 198, 16]) },
      {
        zone: 'card',
        path: boxes([80, 285, 280, 120], [633, 87, 247, 183, 16], [373, 284, 247, 183, 16]),
      },
      { zone: 'main', path: boxes([373, 87, 247, 183, 16]) },
      {
        zone: 'gold',
        path: boxes([850, 12, 31, 31, 15], [98, 337, 41, 6, 3], [92, 427, 31, 31, 15]),
      },
    ],
  },
  studio: { src: studio.src, zones: [{ zone: 'glass', path: boxes([500, 192, 324, 328, 12]) }] },
  atlas: {
    src: atlas.src,
    zones: [
      {
        zone: 'page',
        path: around(
          [87, 386, 174, 86, 10],
          [291, 386, 174, 86, 10],
          [495, 386, 174, 86, 10],
          [699, 386, 174, 86, 10],
        ),
      },
      { zone: 'main', path: boxes([80, 114, 528, 198, 16]) },
      {
        zone: 'gold',
        path: boxes([850, 12, 31, 31, 15], [727, 17, 22, 22, 11], [92, 502, 47, 17, 7]),
      },
    ],
  },
};
