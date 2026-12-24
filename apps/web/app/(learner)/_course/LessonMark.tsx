'use client';

import { BookIcon, ChatIcon, FileIcon, PlayIcon, TargetIcon, UsersIcon } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import type { MyCourseKind } from '../../_api/my-course';
import { PanelTitle } from './CourseView.styles';
import { Mark } from './LessonMark.styles';
import { useIsPlain } from './look';
import type { Playable } from './use-course';

export const LESSON_ICONS: Readonly<Record<MyCourseKind, typeof BookIcon>> = {
  link: FileIcon,
  video: PlayIcon,
  coach: ChatIcon,
  roleplay: UsersIcon,
  lti: TargetIcon,
  scorm: BookIcon,
  cmi5: BookIcon,
  other: BookIcon,
};

interface LessonMarkProps {
  course: Playable;
  /** What a theme without pictures says in its place. */
  plain?: string;
}

/** What a lesson that is not a video looks like before it opens: its icon and its name. */
export function LessonMark({ course: { course }, plain }: LessonMarkProps): JSX.Element | null {
  const isPlain = useIsPlain();
  const Icon = LESSON_ICONS[course.kind ?? 'other'];
  if (isPlain) {
    return plain === undefined ? null : <PanelTitle>{plain}</PanelTitle>;
  }
  // The page's own heading under the player says the name to a screen reader.
  return (
    <Mark aria-hidden="true">
      <span>
        <Icon size={26} />
      </span>
      {course.title}
    </Mark>
  );
}
