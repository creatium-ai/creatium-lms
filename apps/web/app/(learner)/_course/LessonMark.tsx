'use client';

import { UsersIcon, type MakerIconComponent } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import type { LinkActivity } from '@open-lms/contracts';
import type { LinkShown } from '../../_api/link-activity';
import type { MyCourseKind } from '../../_api/my-course';
import { PanelTitle } from './CourseView.styles';
import { CompletedTag } from './DoneMark';
import {
  ArticleIcon,
  BookletIcon,
  CheckedIcon,
  OutsideIcon,
  TalkIcon,
  VideoIcon,
} from './lesson-icons';
import { Mark } from './LessonMark.styles';
import { useLessonFrame } from './look';
import type { Playable } from './use-course';

const LESSON_ICONS: Readonly<Record<MyCourseKind | LinkActivity, MakerIconComponent>> = {
  link: ArticleIcon,
  page: ArticleIcon,
  video: VideoIcon,
  coach: TalkIcon,
  roleplay: UsersIcon,
  lti: OutsideIcon,
  assessment: CheckedIcon,
  simulation: BookletIcon,
  scorm: BookletIcon,
  cmi5: BookletIcon,
  other: BookletIcon,
};

/** A link that is more than a page looks like what it is. */
export const iconOf = ({
  kind,
  activity,
}: { kind: MyCourseKind | null } & LinkShown): MakerIconComponent =>
  LESSON_ICONS[activity ?? kind ?? 'other'];

interface LessonMarkProps {
  course: Playable;
  /** What a theme without pictures says in its place. */
  plain?: string;
}

/** What a lesson that is not a video looks like before it opens: its icon and its name. */
export function LessonMark({ course: lesson, plain }: LessonMarkProps): JSX.Element | null {
  const { course, state } = lesson;
  const isFramed = useLessonFrame() !== null;
  const Icon = iconOf(course);
  if (isFramed) {
    return plain === undefined ? null : <PanelTitle>{plain}</PanelTitle>;
  }
  // The page's own heading under the player says the name to a screen reader.
  return (
    <>
      {state === 'completed' ? <CompletedTag /> : null}
      <Mark aria-hidden="true">
        <span>
          <Icon size={28} strokeWidth={1.5} />
        </span>
        {course.title}
      </Mark>
    </>
  );
}
