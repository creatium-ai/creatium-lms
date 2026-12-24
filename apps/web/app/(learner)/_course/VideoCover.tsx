'use client';

import { CheckIcon, ChevronDownIcon, PlayIcon, RefreshIcon, Spinner } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { clockText, percentOf } from '../_courses/course-row';
import { shareOf, type LivePlayable, type Playable } from './use-course';
import { CoverFrame, Disc, Foot, PlayArea, Rule, Tag, Watched } from './VideoCover.styles';
import { VideoStill } from './VideoStill';

const FULL = 100;

export const PLAY_LABEL: Readonly<Record<Playable['state'], string>> = {
  not_started: 'Play video',
  in_progress: 'Resume video',
  completed: 'Play video again',
};

function PlayButton(props: { label: string; again: boolean; starting: boolean; play: () => void }) {
  const { label, again, starting, play } = props;
  const Icon = again ? RefreshIcon : PlayIcon;
  return (
    <PlayArea
      type="button"
      aria-label={label}
      aria-busy={starting || undefined}
      aria-disabled={starting || undefined}
      onClick={play}
    >
      <Disc data-solid={!again || undefined}>{starting ? <Spinner size="md" /> : <Icon />}</Disc>
    </PlayArea>
  );
}

/** How far they are, as a line. */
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

/** Where it goes on, how far it is and how long it takes, on the picture itself. */
function Standing({ course, resumes }: { course: Playable; resumes: boolean }): JSX.Element {
  const { durationSeconds, video } = course.course;
  const started = course.attempt !== null && course.state !== 'completed';
  const at = resumes && started ? Math.floor(video?.resumeAtSeconds ?? 0) : 0;
  return (
    <Foot>
      {at > 0 ? <span>Resume at {clockText(at)}</span> : null}
      {started ? <WatchedLine percent={percentOf(shareOf(course))} /> : null}
      {durationSeconds === null ? null : (
        <span aria-hidden="true">{clockText(durationSeconds)}</span>
      )}
    </Foot>
  );
}

function RuleLine({ course }: { course: Playable }): JSX.Element | null {
  const { completion } = course.course;
  if (completion?.rule !== 'watched_share' || course.state === 'completed') {
    return null;
  }
  const watched = percentOf(shareOf(course));
  return (
    <Rule>
      <summary>
        Watch {completion.percent}% to complete
        {watched > 0 ? <span>· {watched}% watched</span> : null}
        <ChevronDownIcon size={16} />
      </summary>
      <p>Only time the video really plays counts. Skipping ahead or playing faster adds none.</p>
    </Rule>
  );
}

export interface VideoCoverProps {
  live: LivePlayable;
  /** In place of what the state of the video would call it. */
  label?: string;
  /** False once the place it was left may be out of date. */
  resumes: boolean;
  starting: boolean;
  onPlay: () => void;
}

/** The video before it plays: its picture with one large button, and how it is completed. */
export function VideoCover(props: VideoCoverProps): JSX.Element {
  const { live, label, resumes, starting, onPlay } = props;
  const { course } = live;
  const done = course.state === 'completed';
  return (
    <>
      <CoverFrame>
        <VideoStill live={live} />
        <PlayButton
          label={label ?? PLAY_LABEL[course.state]}
          again={done}
          starting={starting}
          play={onPlay}
        />
        {done ? (
          <Tag>
            <CheckIcon size={14} />
            Done
          </Tag>
        ) : null}
        <Standing course={course} resumes={resumes} />
      </CoverFrame>
      <RuleLine course={course} />
    </>
  );
}
