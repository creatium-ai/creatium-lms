import type { BadgeShape, BrandLook } from '@open-lms/contracts';
import type { JSX } from 'react';
import { wordsOn } from '../_brand/color';

// Each fills the same 48px square, with room for the ring around it.
const SHAPES: Readonly<Record<BadgeShape, string>> = {
  round: 'M24 3a21 21 0 1 1 0 42a21 21 0 1 1 0-42z',
  shield: 'M24 3L42 9v14c0 11-7.5 18.5-18 22C13.5 41.5 6 34 6 23V9z',
  hexagon: 'M24 3l18 10.5v21L24 45L6 34.5v-21z',
  star: 'M24 3l7.9 11.6l13.5 3.9l-8.6 11.2l.4 14L24 39l-13.2 4.7l.4-14L2.6 18.5l13.5-3.9z',
};

interface BadgePictureProps {
  shape: BadgeShape;
  colors: BrandLook;
  size?: number;
}

/**
 * The picture of a badge. Its name is always beside it, so it says nothing by itself. The ring in
 * the second color keeps its shape apart from a dark page.
 */
export function BadgePicture({ shape, colors, size = 48 }: BadgePictureProps): JSX.Element {
  const { mainColor, accentColor } = colors;
  return (
    <svg
      aria-hidden="true"
      data-shape={shape}
      width={size}
      height={size}
      viewBox="0 0 48 48"
      fill="none"
      strokeLinecap="round"
      strokeLinejoin="round"
      style={{ flexShrink: 0 }}
    >
      <path d={SHAPES[shape]} fill={mainColor} stroke={accentColor} strokeWidth={3} />
      <path d="M17 25l5 5l9.5-10" stroke={wordsOn(mainColor)} strokeWidth={3.5} />
    </svg>
  );
}
