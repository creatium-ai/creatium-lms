'use client';

import { styled } from '@mui/material/styles';
import type { JSX } from 'react';
import { TickIcon } from './lesson-icons';
import { BELOW_TABLET } from './Outline.styles';
import { ON_TEAL, TEAL, tealAt } from './tones';

const Circle = styled('span')({
  boxSizing: 'border-box',
  display: 'grid',
  flex: 'none',
  placeItems: 'center',
  width: 22,
  height: 22,
  border: `1.5px solid ${tealAt(26)}`,
  borderRadius: '50%',
  '&[data-done="true"]': { color: ON_TEAL, background: TEAL, border: 0 },
});

/** A circle that is filled, with a check, once the lesson is done. The words beside it say the same. */
export const DoneMark = ({ done }: { done: boolean }): JSX.Element => (
  <Circle data-done={done} aria-hidden="true">
    {done ? <TickIcon size={13} strokeWidth={2.6} /> : null}
  </Circle>
);

const Tag = styled('span')({
  position: 'absolute',
  zIndex: 1,
  top: 18,
  left: 18,
  display: 'flex',
  alignItems: 'center',
  gap: 9,
  height: 40,
  padding: '0 16px 0 10px',
  fontSize: 14,
  fontWeight: 500,
  lineHeight: '22px',
  letterSpacing: 0,
  color: TEAL,
  background: 'rgb(255 253 248 / 94%)',
  borderRadius: 10,
  pointerEvents: 'none',
  [BELOW_TABLET]: { top: 12, left: 12, height: 34, fontSize: 13 },
});

/** In the corner of what a lesson looks like while it does not play. */
export const CompletedTag = (): JSX.Element => (
  <Tag data-completed-tag aria-hidden="true">
    <DoneMark done />
    Completed
  </Tag>
);
