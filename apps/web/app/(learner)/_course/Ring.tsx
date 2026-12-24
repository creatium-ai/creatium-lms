import type { JSX } from 'react';

const BOX = 36;
const WIDTH = 3.6;
const FULL = 100;
const RADIUS = (BOX - WIDTH) / 2;
const CIRCLE = {
  cx: BOX / 2,
  cy: BOX / 2,
  r: RADIUS,
  fill: 'none',
  strokeWidth: WIDTH,
  pathLength: FULL,
};

interface RingProps {
  /** How far, 0 to 1. */
  value: number;
  size: number;
}

/** How far something is, as a circle that fills. The words beside it say the same. */
export function Ring({ value, size }: RingProps): JSX.Element {
  return (
    <svg
      viewBox={`0 0 ${BOX} ${BOX}`}
      width={size}
      height={size}
      style={{ flex: 'none', rotate: '-90deg' }}
      aria-hidden="true"
    >
      <circle {...CIRCLE} stroke="var(--track)" />
      {value > 0 ? (
        <circle
          {...CIRCLE}
          stroke="var(--ring, var(--gold))"
          strokeLinecap="round"
          strokeDasharray={`${value * FULL} ${FULL}`}
        />
      ) : null}
    </svg>
  );
}
