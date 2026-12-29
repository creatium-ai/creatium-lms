'use client';

import type { BrandLook, LearnerThemeId } from '@open-lms/contracts';
import { useId, type JSX } from 'react';
import { roomStyle } from '../../../../(learner)/_themes/studio/room-style';
import { CoverLightSteps } from '../../../../_brand/CoverLight';
import { hasCompanyLook } from '../../../../_brand/palette';
import { recolorFor } from './preview-colors';
import { PREVIEWS, SIZE, type PreviewZone } from './previews';

interface RecoloredProps {
  src: string;
  /** Where, as an SVG path. */
  path: string;
  /** The steps of the filter that gives it them. */
  steps: JSX.Element;
}

/** A part of the picture again, in other colors. */
function Recolored({ src, path, steps }: RecoloredProps): JSX.Element {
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
        {steps}
      </filter>
      <image href={src} {...SIZE} filter={`url(#${id}-colors)`} />
    </g>
  );
}

/** Nothing for the standard look, which the pictures show. */
function stepsFor(zone: PreviewZone, look: BrandLook): JSX.Element | null {
  if (zone === 'photo') {
    return hasCompanyLook(look) ? <CoverLightSteps mainColor={look.mainColor} /> : null;
  }
  const matrix = recolorFor(zone, look);
  return matrix && <feColorMatrix values={matrix.join(' ')} />;
}

/** The coach's initial is the one two-color mark on the Room sample.
 * Keep the status dots in their original progress colors. */
function RoomInitial({ look }: { look: BrandLook }) {
  const style = roomStyle(look);
  if (!style['--solid']) {
    return null;
  }
  return (
    <g>
      <circle cx="302.5" cy="329" r="51" fill={style['--solid']} />
      <text
        x="302.5"
        y="345"
        textAnchor="middle"
        fontSize="43"
        fontWeight="300"
        fill={style['--on-solid']}
      >
        M
      </text>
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
        const steps = stepsFor(zone, look);
        return steps && <Recolored key={zone} src={src} path={path} steps={steps} />;
      })}
      {theme === 'studio' && <RoomInitial look={look} />}
    </svg>
  );
}
