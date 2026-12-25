'use client';

import type { JSX, ReactNode } from 'react';
import { durationText, percentOf } from '../_courses/course-row';
import { About, Card, Rule } from './LessonCard.styles';
import { DownIcon } from './lesson-icons';
import { shareOf, type Playable } from './use-course';

const MINUTE = 60;
const HOUR = 3600;

/** How much of a video has played, in the units of its length: "4 of 8 min". */
export function watchedText(share: number, durationSeconds: number | null): string {
  const seconds = share * (durationSeconds ?? 0);
  const watched = durationText(
    seconds < MINUTE ? Math.floor(seconds) : Math.floor(seconds / MINUTE) * MINUTE,
  );
  const all = durationText(durationSeconds);
  // Rounded, a part can read the same as all of it. The percent never does.
  if (watched === null || watched === all) {
    return `${percentOf(share)}%`;
  }
  const sameUnit = seconds >= MINUTE && (durationSeconds ?? 0) < HOUR;
  return `${sameUnit ? watched.replace(' min', '') : watched} of ${all}`;
}

/** How a video is completed, and how much of it has played. Null: it completes another way. */
export function watchLineOf(lesson: Playable): JSX.Element | null {
  const { completion, durationSeconds } = lesson.course;
  if (completion?.rule !== 'watched_share' || lesson.state === 'completed') {
    return null;
  }
  const rule = `Watch ${completion.percent}% to complete`;
  const share = shareOf(lesson);
  const isStarted = percentOf(share) > 0;
  return (
    <Rule>
      <summary>
        {isStarted ? `You've watched ${watchedText(share, durationSeconds)}` : rule}
        <span>
          <DownIcon size={11} strokeWidth={2.2} />
        </span>
      </summary>
      <p>
        {isStarted ? `${rule}. ` : null}
        Only time the video really plays counts. Skipping ahead or playing faster adds none.
      </p>
    </Rule>
  );
}

interface LessonCardProps {
  /** Left out where the lesson begins with it. */
  title?: string | undefined;
  /** Under the title: where the learner is, and what the lesson came to. */
  children: ReactNode;
  /** The way to the lessons before and after it. */
  steps?: ReactNode;
}

/** Under the player: what is played, how far it is, and where to go next. */
export const LessonCard = ({ title, children, steps }: LessonCardProps): JSX.Element => (
  <Card>
    <About>
      {title === undefined ? null : <h1>{title}</h1>}
      {children}
    </About>
    {steps}
  </Card>
);
