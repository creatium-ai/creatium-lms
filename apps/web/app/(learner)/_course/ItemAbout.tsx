'use client';

import type { JSX } from 'react';
import type { MyOutline } from '../../_api/my-outline';
import { durationText, itemLabel } from '../_courses/course-row';
import { AndDueDay } from '../_courses/DueDay';
import { ownDue } from '../_courses/path-groups';
import { AfterItem, endsAt, Steps } from './AfterItem';
import { LessonCard, watchLineOf } from './LessonCard';
import { isSingle, itemsOf, playableOf, type Place } from './outline-model';

interface ItemProps {
  outline: MyOutline;
  place: Place;
}

/** For a course of one lesson: with that done, the course is, also before the server is asked again. */
export const dueOf = ({ dueAt, state }: MyOutline, { item }: Place) =>
  ownDue(dueAt, [state, item.state].includes('completed'));

/** What the only lesson of a course is, and when it is due. */
const Facts = ({ outline, place }: ItemProps): JSX.Element => (
  <p>
    {[itemLabel(place.item), durationText(place.item.durationSeconds)].filter(Boolean).join(' · ')}
    <AndDueDay due={dueOf(outline, place)} />
  </p>
);

/** How far a video is, then what comes next. Else where the lesson is, or alone, what it is. */
function Where({ outline, place }: ItemProps): JSX.Element {
  const { item, next } = place;
  const watch = watchLineOf(playableOf(outline, item));
  const all = itemsOf(outline);
  if (all.length === 1) {
    return (
      <>
        <Facts outline={outline} place={place} />
        {watch}
      </>
    );
  }
  if (watch !== null) {
    return watch;
  }
  if (item.state === 'completed' && next !== null && !endsAt({ outline, place })) {
    return <p>Next: {next.title}</p>;
  }
  return (
    <p>
      Lesson {all.indexOf(item) + 1} of {all.length}
    </p>
  );
}

const titleOf = ({ outline, place }: ItemProps): string =>
  isSingle(outline) ? outline.title : place.item.title;

/** What is read begins with its title. What is played has it under the player. */
export function BeforeItem(props: ItemProps): JSX.Element | null {
  return props.place.item.kind === 'page' ? (
    <LessonCard title={titleOf(props)}>
      {isSingle(props.outline) ? <Where {...props} /> : null}
    </LessonCard>
  ) : null;
}

/** Under the lesson: what it is called, how far it is, what it came to, and where to go next. */
export function UnderItem(props: ItemProps): JSX.Element {
  const isRead = props.place.item.kind === 'page';
  if (isRead && isSingle(props.outline)) {
    return <AfterItem {...props} />;
  }
  return (
    <LessonCard title={isRead ? undefined : titleOf(props)} steps={<Steps {...props} />}>
      <Where {...props} />
      <AfterItem {...props} />
    </LessonCard>
  );
}
