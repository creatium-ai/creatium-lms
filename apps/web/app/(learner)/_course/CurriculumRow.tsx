'use client';

import { CheckIcon, LockIcon } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import type { LinkShown } from '../../_api/link-activity';
import type { MyItem } from '../../_api/my-outline';
import { VisuallyHidden } from '../../admin/_ui/parts';
import { durationText, itemLabel, percentOf } from '../_courses/course-row';
import { Aside, Facts, KindBox, Name, Row, Tick, Waiting, Words } from './Curriculum.styles';
import { OpeningDay } from '../../_ui/OpeningDay';
import { isOwnDay } from './outline-model';
import { iconOf } from './LessonMark';
import { shareOf } from './use-course';

const ICON = 20;
const CHECK = 18;

export type Lesson = Pick<MyItem, 'title' | 'kind' | 'state' | 'attempt' | 'durationSeconds'> &
  Pick<LinkShown, 'activity'> &
  Pick<MyItem, 'opensAfter' | 'opensAt' | 'optional' | 'addon'>;

const kindOf = (lesson: Lesson, between: string): string =>
  [itemLabel(lesson), durationText(lesson.durationSeconds), lesson.optional && 'Optional']
    .filter(Boolean)
    .join(between);

/** All of it for a screen reader, which sees no mark and no color. */
function factsOf(lesson: Lesson): string {
  const state = {
    not_started: null,
    in_progress: `In progress, ${percentOf(shareOf(lesson))}%`,
    completed: 'Done',
  }[lesson.state];
  return [kindOf(lesson, ' · '), state].filter(Boolean).join(' · ');
}

/** The end of a line: done, how far it is, or that it is the open one. */
function Standing({ lesson, isCurrent }: { lesson: Lesson; isCurrent: boolean }) {
  if (lesson.state === 'completed') {
    return (
      <Tick aria-hidden="true">
        <CheckIcon size={CHECK} />
      </Tick>
    );
  }
  const started = lesson.state === 'in_progress';
  return started || isCurrent ? (
    <Aside aria-hidden="true">{started ? `${percentOf(shareOf(lesson))}%` : 'Now'}</Aside>
  ) : null;
}

interface CurriculumRowProps {
  lesson: Lesson;
  href: string;
  isCurrent: boolean;
  /** The heading above it already says how far it is. */
  isOnly?: boolean;
}

/** A lesson still locked: no link, and what it waits for, said as well as drawn. */
function LockedRow({ lesson, isCurrent }: Omit<CurriculumRowProps, 'href'>): JSX.Element {
  return (
    <li>
      <Waiting aria-current={isCurrent ? 'true' : undefined}>
        <KindBox aria-hidden="true">
          <LockIcon size={ICON} />
        </KindBox>
        <Words>
          <Name>{lesson.title}</Name> <VisuallyHidden>Locked.</VisuallyHidden>{' '}
          <Facts>
            {lesson.optional && 'Optional. '}
            {waitingFor(lesson.opensAfter)}
          </Facts>
        </Words>
      </Waiting>
    </li>
  );
}

/** One lesson of the list: done, open now, started, locked or still to do. */
export function CurriculumRow(props: CurriculumRowProps): JSX.Element {
  const { lesson, href, isCurrent, isOnly = false } = props;
  const Icon = iconOf(lesson);
  if (lesson.opensAfter) {
    return <LockedRow lesson={lesson} isCurrent={isCurrent} />;
  }
  return (
    <li>
      <Row href={href} aria-current={isCurrent ? 'true' : undefined}>
        <KindBox aria-hidden="true">
          <Icon size={ICON} />
        </KindBox>
        <Words>
          <Name>{lesson.title}</Name> <VisuallyHidden>{factsOf(lesson)}</VisuallyHidden>
          <Facts aria-hidden="true">{kindOf(lesson, ', ')}</Facts>
          {lesson.opensAt ? (
            <Facts>
              Opens <OpeningDay iso={lesson.opensAt} />
            </Facts>
          ) : null}
        </Words>
        {isOnly && lesson.state !== 'completed' ? null : (
          <Standing lesson={lesson} isCurrent={isCurrent} />
        )}
      </Row>
    </li>
  );
}

function waitingFor(after: MyItem['opensAfter']) {
  if (after?.opensAt) {
    return (
      <>
        {isOwnDay(after) ? 'Opens' : 'Opens after'} <OpeningDay iso={after.opensAt} />
      </>
    );
  }
  if (after?.alternatives?.length === 0) {
    return after.condition;
  }
  return after?.condition ? 'Opens when ' + after.condition : 'Opens after ' + after?.title;
}
