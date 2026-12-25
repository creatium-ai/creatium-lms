'use client';

import { Spinner } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { clockText, percentOf } from '../_courses/course-row';
import { CompletedTag } from './DoneMark';
import { AgainIcon, StartIcon } from './lesson-icons';
import { shareOf, type LivePlayable, type Playable } from './use-course';
import { CoverFrame, Disc, PlayArea, Tag, Watched } from './VideoCover.styles';
import { VideoStill } from './VideoStill';

const FULL = 100;

export const PLAY_LABEL: Readonly<Record<Playable['state'], string>> = {
  not_started: 'Play video',
  in_progress: 'Resume video',
  completed: 'Play video again',
};

function PlayButton(props: { label: string; again: boolean; starting: boolean; play: () => void }) {
  const { label, again, starting, play } = props;
  const mark = again ? <AgainIcon strokeWidth={1.9} /> : <StartIcon />;
  return (
    <PlayArea
      type="button"
      aria-label={label}
      aria-busy={starting || undefined}
      aria-disabled={starting || undefined}
      onClick={play}
    >
      <Disc data-solid={!again || undefined}>{starting ? <Spinner size="md" /> : mark}</Disc>
    </PlayArea>
  );
}

/** How far they are, as a line along the bottom of the picture. */
function WatchedLine({ percent }: { percent: number }): JSX.Element {
  return (
    <Watched
      role="progressbar"
      aria-label="Your progress"
      aria-valuemin={0}
      aria-valuemax={FULL}
      aria-valuenow={percent}
    >
      <span style={{ width: `${percent}%` }} />
    </Watched>
  );
}

/** All of the line. The tag in the corner and the words under the picture say so. */
const Whole = (): JSX.Element => (
  <Watched aria-hidden="true">
    <span />
  </Watched>
);

/** Where it goes on, how long it takes and how far it is, on the picture itself. */
function Standing({ course }: { course: Playable }): JSX.Element {
  const { durationSeconds, video } = course.course;
  const done = course.state === 'completed';
  const started = course.attempt !== null && !done;
  const at = started ? Math.floor(video?.resumeAtSeconds ?? 0) : 0;
  return (
    <>
      {at > 0 ? <Tag>Resume at {clockText(at)}</Tag> : null}
      {durationSeconds === null ? null : (
        <Tag data-end aria-hidden="true">
          {clockText(durationSeconds)}
        </Tag>
      )}
      {started ? <WatchedLine percent={percentOf(shareOf(course))} /> : null}
      {done ? <Whole /> : null}
    </>
  );
}

export interface VideoCoverProps {
  live: LivePlayable;
  /** In place of what the state of the video would call it. */
  label?: string;
  starting: boolean;
  onPlay: () => void;
}

/** The video before it plays: its picture with one large button. */
export function VideoCover(props: VideoCoverProps): JSX.Element {
  const { live, label, starting, onPlay } = props;
  const { course } = live;
  const done = course.state === 'completed';
  return (
    <CoverFrame>
      <VideoStill live={live} />
      <PlayButton
        label={label ?? PLAY_LABEL[course.state]}
        again={done}
        starting={starting}
        play={onPlay}
      />
      {done ? <CompletedTag /> : null}
      <Standing course={course} />
    </CoverFrame>
  );
}
