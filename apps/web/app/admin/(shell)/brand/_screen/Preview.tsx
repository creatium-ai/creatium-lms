'use client';

import type { BrandLook, LearnerThemeId } from '@open-lms/contracts';
import { useId, type JSX } from 'react';
import { recolorFor, type Matrix } from './preview-colors';
import { PREVIEWS, SIZE } from './previews';

interface RecoloredProps {
  src: string;
  /** Where, as an SVG path. */
  path: string;
  matrix: Matrix;
}

/** A part of the picture again, in other colors. */
function Recolored({ src, path, matrix }: RecoloredProps): JSX.Element {
  const id = useId();
  return (
    <g clipPath={`url(#${id}-where)`}>
      <clipPath id={`${id}-where`}>
        <path d={path} clipRule="evenodd" />
      </clipPath>
      <filter
        id={`${id}-colors`}
        x="0"
        y="0"
        width="100%"
        height="100%"
        colorInterpolationFilters="sRGB"
      >
        <feColorMatrix values={matrix.join(' ')} />
      </filter>
      <image href={src} {...SIZE} filter={`url(#${id}-colors)`} />
    </g>
  );
}

interface PreviewProps {
  theme: LearnerThemeId;
  look: BrandLook;
}

/** A theme's home with sample courses, in the company's colors. */
export function Preview({ theme, look }: PreviewProps): JSX.Element {
  const { src, zones } = PREVIEWS[theme];
  return (
    <svg viewBox={`0 0 ${SIZE.width} ${SIZE.height}`} aria-hidden="true">
      <image href={src} {...SIZE} />
      {zones.map(({ zone, path }) => {
        const matrix = recolorFor(zone, look);
        return matrix ? <Recolored key={zone} src={src} path={path} matrix={matrix} /> : null;
      })}
    </svg>
  );
}
