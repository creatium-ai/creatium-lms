'use client';

import {
  BookIcon,
  ChartIcon,
  ChatIcon,
  FileIcon,
  PlayIcon,
  TargetIcon,
  UsersIcon,
} from '@open-lms/maker-ui';
import type { JSX } from 'react';
import type { LinkActivity } from '@open-lms/contracts';
import type { LinkShown } from '../../_api/link-activity';
import type { MyCourseKind } from '../../_api/my-course';
import { PanelTitle } from './CourseView.styles';
import { Mark } from './LessonMark.styles';
import { useLessonFrame } from './look';
import type { Playable } from './use-course';

const LESSON_ICONS: Readonly<Record<MyCourseKind | LinkActivity, typeof BookIcon>> = {
  link: FileIcon,
  page: FileIcon,
  file: FileIcon,
  session: UsersIcon,
  questions: ChatIcon,
  collection: FileIcon,
  poll: ChartIcon,
  assignment: FileIcon,
  video: PlayIcon,
  coach: ChatIcon,
  roleplay: UsersIcon,
  lti: TargetIcon,
  assessment: TargetIcon,
  simulation: TargetIcon,
  scorm: BookIcon,
  cmi5: BookIcon,
  other: BookIcon,
};

/** A link that is more than a page looks like what it is. */
export const iconOf = ({
  kind,
  activity,
}: { kind: MyCourseKind | null } & LinkShown): typeof BookIcon =>
  LESSON_ICONS[activity ?? kind ?? 'other'];

interface LessonMarkProps {
  course: Playable;
  /** What a theme without pictures says in its place. */
  plain?: string;
}

/** What a lesson that is not a video looks like before it opens: its icon and its name. */
export function LessonMark({ course: { course }, plain }: LessonMarkProps): JSX.Element | null {
  const isFramed = useLessonFrame() !== null;
  const Icon = iconOf(course);
  if (isFramed) {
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
