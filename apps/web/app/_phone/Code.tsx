import type { JSX } from 'react';
import { encode } from 'uqr';
import s from './code.module.css';

/** The empty edge a camera needs around a code, in squares. */
const EDGE = 4;

/** An LMS's own address as a code. A phone's camera opens the site, and the phone app its LMS. */
export function PhoneCode({ address }: { address: string }): JSX.Element {
  const { data, size } = encode(address, { ecc: 'M', border: EDGE });
  const squares = data.flatMap((row, y) =>
    row.flatMap((dark, x) => (dark ? `M${x} ${y}h1v1h-1z` : [])),
  );
  return (
    <svg
      className={s.code}
      viewBox={`0 0 ${size} ${size}`}
      role="img"
      aria-label="Code that opens your LMS"
      shapeRendering="crispEdges"
    >
      <path d={squares.join('')} />
    </svg>
  );
}
