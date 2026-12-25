'use client';

import type { JSX } from 'react';
import type { LinkShown } from '../../_api/link-activity';
import type { MyItem } from '../../_api/my-outline';
import { VisuallyHidden } from '../../admin/_ui/parts';
import { durationText, itemLabel, percentOf } from '../_courses/course-row';
import { Aside, Facts, KindBox, LessonName, Row, Words } from './Curriculum.styles';
import { DoneMark } from './DoneMark';
import { iconOf } from './LessonMark';
import { shareOf } from './use-course';

const ICON = { size: 20, strokeWidth: 1.7 };

export type Lesson = Pick<MyItem, 'title' | 'kind' | 'state' | 'attempt' | 'durationSeconds'> &
  Pick<LinkShown, 'activity'>;

const kindOf = (lesson: Lesson, between: string): string =>
  [itemLabel(lesson), durationText(lesson.durationSeconds)].filter(Boolean).join(between);

/** All of it for a screen reader, which sees no mark and no color. */
function factsOf(lesson: Lesson): string {
  const state = {
    not_started: null,
    in_progress: `In progress, ${percentOf(shareOf(lesson))}%`,
    completed: 'Done',
  }[lesson.state];
  return [kindOf(lesson, ' · '), state].filter(Boolean).join(' · ');
}

/** The end of a line: done, how far it is, or still to do. */
const Standing = ({ lesson }: { lesson: Lesson }): JSX.Element =>
  lesson.state === 'in_progress' ? (
    <Aside aria-hidden="true">{percentOf(shareOf(lesson))}%</Aside>
  ) : (
    <DoneMark done={lesson.state === 'completed'} />
  );

interface CurriculumRowProps {
  lesson: Lesson;
  href: string;
  isCurrent: boolean;
}

/** One lesson of the list: done, started or still to do. The open one has a ground of its own. */
export function CurriculumRow({ lesson, href, isCurrent }: CurriculumRowProps): JSX.Element {
  const Icon = iconOf(lesson);
  return (
    <li>
      <Row href={href} aria-current={isCurrent ? 'true' : undefined}>
        <KindBox aria-hidden="true">
          <Icon {...ICON} />
        </KindBox>
        <Words>
          <LessonName>{lesson.title}</LessonName> <VisuallyHidden>{factsOf(lesson)}</VisuallyHidden>
          <Facts aria-hidden="true">{kindOf(lesson, ', ')}</Facts>
        </Words>
        <Standing lesson={lesson} />
      </Row>
    </li>
  );
}
