'use client';

import { ArrowRightIcon, CheckCircleIcon, ChevronLeftIcon } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import type { MyOutline } from '../../_api/my-outline';
import { ActionLink } from '../../admin/_ui/parts';
import { CertificateButton, type CertificateView } from '../_certificates/Certificate';
import { LocalDate } from '../_courses/LocalDate';
import { Step, StepsRow } from './AfterItem.styles';
import { useCalls } from './calls';
import { DoneBanner, Outcome } from './CourseView.styles';
import { doneIn, isMarkedSingle, requiredItems, type Place } from './outline-model';
import { completedOn } from '../_courses/completed-on';

interface AfterItemProps {
  outline: MyOutline;
  place: Place;
  certificate?: CertificateView;
}

/** Every required item, also one that was added after the course was completed. */
export const allDone = (outline: MyOutline): boolean => {
  const items = requiredItems(outline);
  return items.length > 0 && outline.state === 'completed' && doneIn(items) === items.length;
};

/** Announced when it appears, without moving focus: the learner may still be watching. */
function CompletionNotice({ outline, place }: AfterItemProps): JSX.Element {
  const { state, attempt } = place.item;
  const isCourse = isMarkedSingle(outline) || allDone(outline);
  const completedAt = isCourse ? completedOn(outline) : (attempt?.completedAt ?? null);
  return (
    <div role="status">
      {isCourse || state === 'completed' ? (
        <DoneBanner>
          <CheckCircleIcon size={20} />
          <b>{isCourse ? 'Course completed' : 'Lesson completed'}</b>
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

/** A neighbour that is still locked is not offered. */
const offered = (item: Place['next']): Place['next'] => (item?.opensAfter ? null : item);

/** Beside the title, and at the bottom of a phone. Nothing moves on by itself. */
export function Steps({ outline, place }: AfterItemProps): JSX.Element | null {
  const { itemPath } = useCalls();
  const { item } = place;
  const previous = offered(place.previous);
  const next = offered(place.next);
  const { courseId } = outline;
  if (previous === null && next === null) {
    return null;
  }
  return (
    <StepsRow
      aria-label="Previous and next lesson"
      data-in-reach
      data-done={item.state === 'completed'}
    >
      {previous === null ? null : (
        <Step
          href={itemPath(courseId, previous.id)}
          aria-label={`Previous lesson: ${previous.title}`}
          data-back
        >
          <ChevronLeftIcon />
          <span>Previous</span>
        </Step>
      )}
      {next === null ? null : (
        <Step
          href={itemPath(courseId, next.id)}
          aria-label={`Next lesson: ${next.title}`}
          data-main="true"
        >
          Next lesson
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
  return left === 1 ? 'See the lesson still to do' : `See the ${left} lessons still to do`;
}

/** Nothing to go on to from here: back to the rest of the course, or to the other courses. */
function Onwards({ outline }: Pick<AfterItemProps, 'outline'>): JSX.Element {
  const { coursePath, home } = useCalls();
  const items = requiredItems(outline);
  return allDone(outline) ? (
    <ActionLink href={home.href}>
      Back to {home.title}
      <ArrowRightIcon />
    </ActionLink>
  ) : (
    <ActionLink href={coursePath(outline.courseId)}>
      {whereTo(items.length - doneIn(items))}
      <ArrowRightIcon />
    </ActionLink>
  );
}

/** What the item came to, and where to go once there is no next one to open. */
export function AfterItem({ outline, place, certificate }: AfterItemProps): JSX.Element {
  const { item, next } = place;
  const ends = item.state === 'completed' && (offered(next) === null || allDone(outline));
  return (
    <Outcome>
      <CompletionNotice outline={outline} place={place} />
      {certificate && allDone(outline) ? <CertificateButton {...certificate} /> : null}
      {ends ? <Onwards outline={outline} /> : null}
    </Outcome>
  );
}
