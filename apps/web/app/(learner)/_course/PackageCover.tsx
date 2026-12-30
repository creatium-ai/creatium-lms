'use client';

import { CheckIcon } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { percentOf } from '../_courses/course-row';
import { shareOf } from './use-course';
import { PlayButton, WatchedLine, type VideoCoverProps } from './VideoCover';
import { CoursePicture, CoverFrame, CoverName, Foot, Tag } from './VideoCover.styles';

interface PackageCoverProps extends VideoCoverProps {
  label: string;
}

/** A lesson among the words of a page, before it opens: its course's picture is one large button. */
export function PackageCover({ live, label, starting, onPlay }: PackageCoverProps): JSX.Element {
  const { course, picture } = live;
  const done = course.state === 'completed';
  return (
    <CoverFrame data-in-page>
      <CoursePicture src={picture} alt="" />
      <PlayButton label={label} again={done} starting={starting} play={onPlay} />
      {done ? (
        <Tag>
          <CheckIcon size={14} />
          Done
        </Tag>
      ) : null}
      <Foot>
        {/* The page's own heading says the name to a screen reader. */}
        <CoverName aria-hidden="true">{course.course.title}</CoverName>
        {course.attempt === null || done ? null : (
          <WatchedLine percent={percentOf(shareOf(course))} />
        )}
      </Foot>
    </CoverFrame>
  );
}
