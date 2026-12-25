'use client';

import { Notice } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import type { MyItem, MyOutline } from '../../_api/my-outline';
import type { AuthPaths } from '../../admin/_ui/StateActions';
import { durationText, itemLabel } from '../_courses/course-row';
import { coursePath, MY_COURSES_PATH, MY_COURSES_TITLE } from '../_ui/routes';
import { AfterItem, endsAt, Steps } from './AfterItem';
import { BackLink, MidwayMessage, OpenFailed } from './CourseParts';
import { Description } from './CourseView.styles';
import { LessonCard, watchLineOf } from './LessonCard';
import { useLessonFrame } from './look';
import { isSingle, itemsOf, placeOf, playableOf, type Place } from './outline-model';
import { Outcomes } from './Outcomes';
import { Curriculum, OneLesson } from './Curriculum';
import { Column, Split } from './Outline.styles';
import { PLAYERS } from './players';
import { useItem, useOutline } from './use-item';
import type { Live, Midway } from './use-live';
import { PlayedContext } from './words';

const GONE: Midway = { kind: 'item_not_found', requestId: null };

export interface ItemViewProps {
  outline: MyOutline;
  itemId: string;
  /** What the course is about, where its only item is drawn as the course itself. */
  about?: string | null;
  paths: AuthPaths;
  /** The new tab of "Open the page" was sent back here: the page did not open. */
  openFailed?: boolean;
}

const linkTo = ({ title, courseId }: MyOutline) => ({ title, href: coursePath(courseId) });

/** Under the title: how far a video is, then what comes next. Else where it is, or alone, what it is. */
function Where({ outline, place }: { outline: MyOutline; place: Place }): JSX.Element {
  const { item, next } = place;
  const watch = watchLineOf(playableOf(outline, item));
  if (watch !== null) {
    return watch;
  }
  const all = itemsOf(outline);
  if (all.length === 1) {
    const facts = [itemLabel(item), durationText(item.durationSeconds)];
    return <p>{facts.filter(Boolean).join(' · ')}</p>;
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

/** For someone who had finished the course before this item was put in it. */
function AddedLater({ outline, place }: { outline: MyOutline; place: Place }): JSX.Element | null {
  return outline.state === 'completed' && place.item.state !== 'completed' ? (
    <Notice tone="info">
      You have completed this course. This item was added later, and your course stays completed.
    </Notice>
  ) : null;
}

interface OpenItemProps extends Pick<ItemViewProps, 'paths'> {
  live: Live<MyOutline>;
  place: Place;
  about: string | null;
  openFailed: boolean;
}

const TO_COURSES = { title: MY_COURSES_TITLE, href: MY_COURSES_PATH };

/** The player and what has to be said before it, in the frame of a theme that has one. */
function Opened({ live, place, paths, openFailed }: OpenItemProps): JSX.Element {
  const Frame = useLessonFrame();
  const outline = live.now;
  const single = isSingle(outline);
  const { item } = place;
  const played = useItem(live, item);
  const Player = PLAYERS[item.kind];
  const player = (
    <>
      <AddedLater outline={outline} place={place} />
      {openFailed ? <OpenFailed /> : null}
      {outline.available ? (
        <Player live={played} paths={paths} />
      ) : (
        <Notice tone="neutral">This course is no longer available.</Notice>
      )}
    </>
  );
  if (Frame === null) {
    return player;
  }
  const title = single ? outline.title : item.title;
  return (
    <Frame title={title} lesson={played.course} back={single ? TO_COURSES : linkTo(outline)}>
      {player}
    </Frame>
  );
}

function OpenItem(props: OpenItemProps): JSX.Element {
  const { live, place, about } = props;
  const outline = live.now;
  const { item } = place;
  const single = isSingle(outline);
  const text = about ?? item.description;
  return (
    <Column>
      {single ? <BackLink /> : <BackLink {...linkTo(outline)} />}
      <Opened {...props} />
      <LessonCard
        title={single ? outline.title : item.title}
        steps={<Steps outline={outline} place={place} />}
      >
        <Where outline={outline} place={place} />
        <AfterItem outline={outline} place={place} />
      </LessonCard>
      {text ? <Description>{text}</Description> : null}
      {single ? <Outcomes objectives={outline.objectives} /> : null}
    </Column>
  );
}

interface ItemPageProps extends OpenItemProps {
  outline: MyOutline;
}

/** What stands beside the player: the whole course, which can be this one lesson. */
function Beside({ outline, item }: { outline: MyOutline; item: MyItem }): JSX.Element {
  const { title, courseId } = outline;
  if (isSingle(outline)) {
    return <OneLesson lesson={{ ...item, title }} href={coursePath(courseId)} />;
  }
  return <Curriculum outline={outline} currentId={item.id} />;
}

/** The player and its title, with the whole course beside them. In a frame, the player alone. */
function ItemPage({ outline, ...open }: ItemPageProps): JSX.Element {
  const isFramed = useLessonFrame() !== null;
  return (
    <PlayedContext value={isSingle(outline) ? 'course' : 'item'}>
      {isFramed ? (
        <Opened {...open} />
      ) : (
        <Split data-lesson-page>
          <OpenItem {...open} />
          <Beside outline={outline} item={open.place.item} />
        </Split>
      )}
    </PlayedContext>
  );
}

/** One item of a course made of modules: its player, what comes next, and the whole course. */
export function ItemView(props: ItemViewProps): JSX.Element {
  const { outline: source, itemId, about = null, paths, openFailed = false } = props;
  const live = useOutline(source);
  const outline = live.now;
  const place = placeOf(outline, itemId);
  if (live.midway !== null || place === null) {
    const midway = live.midway ?? GONE;
    const back = midway.kind === GONE.kind ? linkTo(outline) : undefined;
    return <MidwayMessage midway={midway} paths={paths} course={back} />;
  }
  const failed = openFailed && outline === source;
  return <ItemPage {...{ live, outline, place, about, paths }} openFailed={failed} />;
}
