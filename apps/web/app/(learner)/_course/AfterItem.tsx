'use client';

import { ArrowRightIcon, CheckCircleIcon } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import type { MyOutline } from '../../_api/my-outline';
import { ActionLink } from '../../admin/_ui/parts';
import { LocalDate } from '../_courses/LocalDate';
import { coursePath, itemPath, MY_COURSES_PATH, MY_COURSES_TITLE } from '../_ui/routes';
import { Step, StepsRow } from './AfterItem.styles';
import { DoneBanner, Outcome } from './CourseView.styles';
import { BackIcon, OnIcon } from './lesson-icons';
import { doneIn, itemsOf, type Place } from './outline-model';

interface AfterItemProps {
  outline: MyOutline;
  place: Place;
}

const ARROW = { size: 16, strokeWidth: 1.7 };

const allDone = (outline: MyOutline): boolean => {
  const items = itemsOf(outline);
  return outline.state === 'completed' && doneIn(items) === items.length;
};

/** Announced when it appears, without moving focus: the learner may still be watching. */
function Finished({ outline, place }: AfterItemProps): JSX.Element {
  const { state, attempt } = place.item;
  const isCourse = allDone(outline);
  const completedAt = isCourse ? outline.completedAt : (attempt?.completedAt ?? null);
  return (
    <div role="status">
      {state === 'completed' ? (
        <DoneBanner>
          <CheckCircleIcon size={20} />
          <b>{isCourse ? 'Course completed' : 'Item completed'}</b>
          {completedAt === null ? null : (
            <span>
              on <LocalDate iso={completedAt} />
            </span>
          )}
        </DoneBanner>
      ) : null}
    </div>
  );
}

/** Beside the title, and at the bottom of a phone. Nothing moves on by itself. */
export function Steps({ outline, place }: AfterItemProps): JSX.Element | null {
  const { item, previous, next } = place;
  const { courseId } = outline;
  if (previous === null && next === null) {
    return null;
  }
  return (
    <StepsRow aria-label="Previous and next item" data-in-reach>
      {previous === null ? null : (
        <Step
          href={itemPath(courseId, previous.id)}
          aria-label={`Previous lesson: ${previous.title}`}
          data-back
        >
          <BackIcon {...ARROW} />
          <span>Previous</span>
        </Step>
      )}
      {next === null ? null : (
        <Step
          href={itemPath(courseId, next.id)}
          aria-label={`Next lesson: ${next.title}`}
          data-main={item.state === 'completed'}
        >
          Next lesson
          <OnIcon {...ARROW} />
        </Step>
      )}
    </StepsRow>
  );
}

function whereTo(left: number): string {
  // All is done here, and the server has yet to say so of the course.
  if (left === 0) {
    return 'Back to the course';
  }
  return left === 1 ? 'See the item still to do' : `See the ${left} items still to do`;
}

/** The last item is done: back to the rest of the course, or on to the other courses. */
function Onwards({ outline }: Pick<AfterItemProps, 'outline'>): JSX.Element {
  const items = itemsOf(outline);
  return allDone(outline) ? (
    <ActionLink href={MY_COURSES_PATH}>
      Back to {MY_COURSES_TITLE}
      <ArrowRightIcon />
    </ActionLink>
  ) : (
    <ActionLink href={coursePath(outline.courseId)}>
      {whereTo(items.length - doneIn(items))}
      <ArrowRightIcon />
    </ActionLink>
  );
}

/** Whether there is nothing to go on to: the last item is done, or all of them. */
export const endsAt = ({ outline, place }: AfterItemProps): boolean =>
  place.item.state === 'completed' && (place.next === null || allDone(outline));

/** What the item came to, and where to go once there is no next one. */
export function AfterItem({ outline, place }: AfterItemProps): JSX.Element {
  const ends = endsAt({ outline, place });
  return (
    <Outcome data-quiet={!ends || undefined}>
      <Finished outline={outline} place={place} />
      {ends ? <Onwards outline={outline} /> : null}
    </Outcome>
  );
}
