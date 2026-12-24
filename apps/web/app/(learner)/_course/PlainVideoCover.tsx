'use client';

import { Button, PlayIcon } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { Lines } from './CourseView.styles';
import { ProgressBar } from './ProgressBar';
import { shareOf, type Playable } from './use-course';
import { CoverBox } from './Video.styles';
import type { VideoCoverProps } from './VideoCover';

const START_LABEL: Readonly<Record<Playable['state'], string>> = {
  not_started: 'Start the video',
  in_progress: 'Continue the video',
  completed: 'Watch again',
};

/** The video before it plays, in a theme without pictures: a button and how it is completed. */
export function PlainVideoCover({ live, label, starting, onPlay }: VideoCoverProps): JSX.Element {
  const { course } = live;
  const { completion } = course.course;
  const toWatch = completion?.rule === 'watched_share' && course.state !== 'completed';
  const percent = toWatch ? completion.percent : null;
  return (
    <CoverBox>
      <Button size="lg" startIcon={<PlayIcon />} loading={starting} onClick={onPlay}>
        {label ?? START_LABEL[course.state]}
      </Button>
      <Lines>
        {percent === null ? null : <p>It is completed once you have watched {percent}% of it.</p>}
        <p data-more>
          Only time the video really plays counts. Skipping ahead or playing faster adds none.
        </p>
      </Lines>
      {course.attempt === null ? null : <ProgressBar value={shareOf(course)} target={percent} />}
    </CoverBox>
  );
}
