'use client';

import { styled } from '@mui/material/styles';
import { useId, type JSX } from 'react';
import { percentOf } from '../_courses/course-row';
import { useLessonFrame } from './look';

const TRACK_HEIGHT = 6;
const FULL = 100;

const Root = styled('div')(({ theme }) => ({ display: 'grid', gap: theme.maker.space.xxs }));

const Head = styled('div')(({ theme }) => ({
  ...theme.typography.label,
  display: 'flex',
  justifyContent: 'space-between',
  gap: theme.maker.space.sm,
  color: theme.maker.text.primary,
  '& b': { fontWeight: 600, fontVariantNumeric: 'tabular-nums' },
}));

const Track = styled('div')({
  position: 'relative',
  height: TRACK_HEIGHT,
  borderRadius: TRACK_HEIGHT / 2,
  background: 'var(--track)',
});

const Fill = styled('span')({
  display: 'block',
  height: '100%',
  borderRadius: TRACK_HEIGHT / 2,
  background: 'var(--gold)',
});

// Where the course completes, as a notch on the track.
const Mark = styled('span')(({ theme }) => ({
  position: 'absolute',
  top: -3,
  bottom: -3,
  width: 2,
  background: theme.maker.text.primary,
}));

const Hint = styled('span')(({ theme }) => ({
  ...theme.typography.caption,
  color: theme.maker.text.secondary,
}));

export interface ProgressBarProps {
  /** The server's progress, 0 to 1; 1 once it is completed. */
  value: number;
  /** The percent at which the course completes; null draws no notch. */
  target: number | null;
}

/** How far the learner is, in a bar and in figures. It only ever shows the server's number. */
export function ProgressBar({ value, target }: ProgressBarProps): JSX.Element | null {
  const label = useId();
  const isFramed = useLessonFrame() !== null;
  const percent = percentOf(value);
  // A frame says it in words, under the player.
  if (isFramed) {
    return null;
  }
  return (
    <Root>
      <Head>
        <span id={label}>Your progress</span>
        <b>{percent}%</b>
      </Head>
      <Track
        role="progressbar"
        aria-labelledby={label}
        aria-valuemin={0}
        aria-valuemax={FULL}
        aria-valuenow={percent}
      >
        <Fill style={{ width: `${percent}%` }} />
        {target !== null && target < FULL ? (
          <Mark aria-hidden="true" style={{ left: `${target}%` }} />
        ) : null}
      </Track>
      {target === null ? null : <Hint>Completes at {target}%</Hint>}
    </Root>
  );
}
