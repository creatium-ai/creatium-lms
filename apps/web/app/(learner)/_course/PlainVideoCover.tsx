'use client';

import { styled } from '@mui/material/styles';
import { PlayIcon, Spinner } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { PLAY_LABEL, type VideoCoverProps } from './VideoCover';

const Dark = styled('div')({
  display: 'grid',
  placeItems: 'center',
  width: '100%',
  aspectRatio: '16 / 9',
  background: '#0a0807',
  borderRadius: 12,
  '& > button': {
    display: 'grid',
    placeItems: 'center',
    width: 44,
    height: 44,
    color: 'var(--on-fill)',
    background: 'var(--fill)',
    borderRadius: '50%',
  },
});

/** In a frame a video plays as it opens. Until it does, or where a browser waits for a press, one button. */
export function PlainVideoCover({ live, label, starting, onPlay }: VideoCoverProps): JSX.Element {
  return (
    <Dark data-film>
      <button
        type="button"
        aria-label={label ?? PLAY_LABEL[live.course.state]}
        aria-busy={starting || undefined}
        onClick={onPlay}
      >
        {starting ? <Spinner size="sm" /> : <PlayIcon size={20} />}
      </button>
    </Dark>
  );
}
