import { type CornerShape } from '@open-lms/contracts';
import { filled, isFor } from './css.js';
import { type Styles } from './evidence.js';

/** A button as such, not a part or a state of one. */
const BUTTON = /^(button|[.\w-]*(btn|button)([-_]{1,2}primary)?)$/i;
const LENGTH = /^([\d.]+)(px|rem|em|%)?/;
const PIXELS: Record<string, number> = { px: 1, rem: 16, em: 16, '%': 1 };

const SQUARE = 3;
const SOFT = 15;

function pixelsOf(value: string): number | undefined {
  const [, size, unit = 'px'] = LENGTH.exec(value.trim()) ?? [];
  return size === undefined ? undefined : Number.parseFloat(size) * PIXELS[unit];
}

/** The shape most of the buttons have. */
export function cornersOf({ rules, variables }: Styles): CornerShape | null {
  const sizes = rules
    .filter((rule) => isFor(rule, BUTTON))
    .flatMap(({ sets }) => sets.filter(([property]) => property === 'border-radius'))
    .map(([, value]) => pixelsOf(filled(value, variables)))
    .filter((size) => size !== undefined)
    .sort((one, other) => one - other);
  if (sizes.length === 0) {
    return null;
  }
  const middle = sizes[Math.floor(sizes.length / 2)];
  if (middle <= SQUARE) {
    return 'square';
  }
  return middle <= SOFT ? 'soft' : 'round';
}
