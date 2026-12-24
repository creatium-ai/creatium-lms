'use client';

import { BookIcon, ChatIcon, FileIcon, PlayIcon, TargetIcon, UsersIcon } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import type { MyCourseKind } from '../../_api/my-course';
import { Mark } from './LessonMark.styles';
import type { Playable } from './use-course';

const ICONS: Readonly<Record<MyCourseKind, typeof BookIcon>> = {
  link: FileIcon,
  video: PlayIcon,
  coach: ChatIcon,
  roleplay: UsersIcon,
  lti: TargetIcon,
  scorm: BookIcon,
  cmi5: BookIcon,
  other: BookIcon,
};

/** What a lesson that is not a video looks like before it opens: its icon and its name. */
export function LessonMark({ course: { course } }: { course: Playable }): JSX.Element {
  const Icon = ICONS[course.kind ?? 'other'];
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
