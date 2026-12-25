'use client';

import { styled } from '@mui/material/styles';
import type { JSX } from 'react';

const BOX = 120;
const FULL = 100;
const CIRCLE = {
  cx: BOX / 2,
  cy: BOX / 2,
  r: 54,
  fill: 'none',
  strokeWidth: 10,
  pathLength: FULL,
};

const Root = styled('span')({
  position: 'relative',
  display: 'grid',
  flex: 'none',
  placeItems: 'center',
  width: 78,
  height: 78,
  fontSize: 19,
  fontWeight: 500,
  letterSpacing: '-0.03em',
  '& svg': { position: 'absolute', inset: 0, width: '100%', height: '100%', rotate: '-90deg' },
});

interface RingProps {
  /** How far, 0 to 1. */
  value: number;
  /** The same as a whole number. */
  percent: number;
}

/** How far a course is, as a circle that fills on the main color. The words beside it say the same. */
export function Ring({ value, percent }: RingProps): JSX.Element {
  return (
    <Root aria-hidden="true">
      <svg viewBox={`0 0 ${BOX} ${BOX}`}>
        <circle {...CIRCLE} stroke="color-mix(in srgb, var(--on-teal) 18%, transparent)" />
        {value > 0 ? (
          <circle
            {...CIRCLE}
            stroke="var(--meter-on-teal)"
            strokeLinecap="round"
            strokeDasharray={`${value * FULL} ${FULL}`}
          />
        ) : null}
      </svg>
      {percent}%
    </Root>
  );
}
