'use client';

import type { BadgeShape, BrandLook } from '@open-lms/contracts';
import { useState, type JSX } from 'react';
import { wordsOn } from '../_brand/color';

// Each fills the same 48px square, with room for the ring around it.
const SHAPES: Readonly<Record<BadgeShape, string>> = {
  round: 'M24 3a21 21 0 1 1 0 42a21 21 0 1 1 0-42z',
  shield: 'M24 3L42 9v14c0 11-7.5 18.5-18 22C13.5 41.5 6 34 6 23V9z',
  hexagon: 'M24 3l18 10.5v21L24 45L6 34.5v-21z',
  star: 'M24 3l7.9 11.6l13.5 3.9l-8.6 11.2l.4 14L24 39l-13.2 4.7l.4-14L2.6 18.5l13.5-3.9z',
};
const USUAL_SIZE = 48;

interface BadgeShapeProps {
  shape: BadgeShape;
  colors: BrandLook;
  size?: number;
}

/** A plain shape in the colors of the company. The ring keeps it apart from a dark page. */
export function BadgeDrawing({ shape, colors, size = USUAL_SIZE }: BadgeShapeProps): JSX.Element {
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

interface BadgePictureProps extends BadgeShapeProps {
  /** The address of the company's own picture. None: the shape is drawn. */
  picture?: string | null;
}

/**
 * The picture of a badge. Its name is always beside it, so it says nothing by itself. One that does
 * not load, as when it was replaced a moment ago, leaves the shape.
 */
export function BadgePicture({ picture, ...drawing }: BadgePictureProps): JSX.Element {
  const [broken, setBroken] = useState<string | null>(null);
  const { size = USUAL_SIZE } = drawing;
  return picture && picture !== broken ? (
    <img
      src={picture}
      alt=""
      width={size}
      height={size}
      style={{ flexShrink: 0, objectFit: 'contain' }}
      onError={() => setBroken(picture)}
    />
  ) : (
    <BadgeDrawing {...drawing} />
  );
}
