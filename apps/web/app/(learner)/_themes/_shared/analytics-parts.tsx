import type { JSX, ReactNode } from 'react';
import { useLook } from './look';

export function Stat({ label, children }: { label: string; children: ReactNode }): JSX.Element {
  return (
    <div>
      <dt>{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

/** Stands where a figure would, and says why there is none. */
export function NoFigure({ why }: { why: string }): JSX.Element {
  const { analytics: styles } = useLook();
  return <span className={styles.dash} role="img" aria-label={why} />;
}

export interface Point {
  id: string;
  label: string;
  value: number;
}

const FULL = 100;

interface ChartProps {
  points: readonly Point[];
  top: number;
  /** Bars for how many there were in each month, a line for how one thing changes. */
  kind: 'bars' | 'line';
}

/** Bars stand in the middle of their share of the width. A line goes from edge to edge. */
const across = (kind: ChartProps['kind'], index: number, count: number): number =>
  kind === 'bars' ? ((index + 0.5) / count) * FULL : (index / Math.max(1, count - 1)) * FULL;

/** The line stretches with the panel. Dots, bars and text sit on top of it, so they never stretch. */
export function Chart({ points, top, kind }: ChartProps): JSX.Element {
  const { analytics: styles } = useLook();
  const placed = points.map((point, index) => ({
    ...point,
    x: across(kind, index, points.length),
    y: (point.value / top) * FULL,
  }));
  return (
    <div className={styles.chart} data-kind={kind}>
      {[top, top / 2, 0].map((mark) => (
        <span
          key={mark}
          className={styles.mark}
          style={{ bottom: `${(mark / top) * FULL}%` }}
          aria-hidden="true"
        >
          {mark}
        </span>
      ))}
      <div className={styles.plot}>
        {kind === 'bars' ? null : (
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
            <polyline points={placed.map(({ x, y }) => `${x},${FULL - y}`).join(' ')} />
          </svg>
        )}
        <ol>
          {placed.map(({ id, label, value, x, y }) => (
            <li key={id} style={{ left: `${x}%` }} data-none={value === 0 || undefined}>
              {kind === 'bars' ? <i style={{ height: `${y}%` }} /> : null}
              <b style={{ bottom: `${y}%` }}>{value}</b>
              <span>{label}</span>
            </li>
          ))}
        </ol>
      </div>
    </div>
  );
}
