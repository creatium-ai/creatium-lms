'use client';

import { Notice } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import type { MyItem, MyOutline } from '../../_api/my-outline';
import type { AuthPaths } from '../../admin/_ui/StateActions';
import { accessOf } from '../_courses/access';
import { AndAccess } from '../_courses/AccessLine';
import { durationText, itemLabel } from '../_courses/course-row';
import { AndDueDay } from '../_courses/DueDay';
import { dueOfCourse } from '../_courses/path-groups';
import { AfterItem, Steps } from './AfterItem';
import { useCalls } from './calls';
import { ClosedNotice } from './ClosedNotice';
import { BackLink, canTryAgain, MidwayMessage, OpenFailed } from './CourseParts';
import { Description, Title, TitleRow } from './CourseView.styles';
import { LockedLesson } from './LockedLesson';
import { useLessonFrame } from './look';
import {
  isMarkedSingle,
  isSingle,
  itemsOf,
  placeOf,
  playableOf,
  type Place,
} from './outline-model';
import { Outcomes } from './Outcomes';
import { Curriculum, OneLesson } from './Curriculum';
import { Column, Split } from './Outline.styles';
import { OpenedPlayer } from './players';
import { useItem, useOutline } from './use-item';
import type { Midway } from './midway';
import type { Live } from './use-live';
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

/** For a course of one lesson: with that done, the course is, also before the server is asked again. */
const dueOf = (outline: MyOutline, { item }: Place) =>
  dueOfCourse(outline, [outline.state, item.state].includes('completed'));

/** Where a lesson was opened from: its course, or, where it is all of it, what is around that. */
function useBack(outline: MyOutline): { title: string; href: string } {
  const { coursePath, home } = useCalls();
  const { title, courseId } = outline;
  return isSingle(outline) ? home : { title, href: coursePath(courseId) };
}

/** Under the title: where it is in the course. Alone, what it is. */
function Where({ outline, place }: { outline: MyOutline; place: Place }): JSX.Element {
  const { item } = place;
  const all = itemsOf(outline);
  if (all.length === 1) {
    const facts = [itemLabel(item), durationText(item.durationSeconds)];
    return (
      <p>
        {facts.filter(Boolean).join(' · ')}
        <AndDueDay due={dueOf(outline, place)} />
        <AndAccess access={outline.ended ? null : accessOf(outline)} />
      </p>
    );
  }
  return (
    <p>
      Lesson {all.indexOf(item) + 1} of {all.length}
    </p>
  );
}

/** For someone who had finished the course before this item was put in it. */
function AddedLater({ outline, place }: { outline: MyOutline; place: Place }): JSX.Element | null {
  const isFinished = outline.state === 'completed' && !outline.completedByHand;
  return isFinished && place.item.state !== 'completed' ? (
    <Notice tone="info">
      You have completed this course. This item was added later, and your course stays completed.
    </Notice>
  ) : null;
}

const ItemTitle = ({ outline, place }: { outline: MyOutline; place: Place }): JSX.Element => (
  <Title>
    <h1>{isSingle(outline) ? outline.title : place.item.title}</h1>
    <Where outline={outline} place={place} />
  </Title>
);

interface OpenItemProps extends Pick<ItemViewProps, 'paths'> {
  live: Live<MyOutline>;
  place: Place;
  about: string | null;
  openFailed: boolean;
}

type StageProps = Pick<OpenItemProps, 'live' | 'place' | 'paths'>;

/** The player of the lesson, or why there is none to show. */
function Stage({ live, place, paths }: StageProps): JSX.Element {
  const outline = live.now;
  const { item } = place;
  const played = useItem(live, item);
  if (!outline.available) {
    return <ClosedNotice endsAt={outline.endsAt} ended={outline.ended} />;
  }
  if (item.opensAfter) {
    return (
      <LockedLesson
        outline={outline}
        after={item.opensAfter.title}
        condition={item.opensAfter.condition}
        alternatives={item.opensAfter.alternatives}
      />
    );
  }
  return <OpenedPlayer key={`${item.id}:${item.kind}`} item={item} live={played} paths={paths} />;
}

/** A closed course or a locked lesson says why in place of the player: another try cannot help. */
const canRetry = (outline: MyOutline, item: MyItem): boolean =>
  canTryAgain(outline) && !item.opensAfter;

/** The player and what has to be said before it, in the frame of a theme that has one. */
function Opened({ live, place, paths, openFailed }: OpenItemProps): JSX.Element {
  const Frame = useLessonFrame();
  const outline = live.now;
  const back = useBack(outline);
  const single = isSingle(outline);
  const { item } = place;
  const player = (
    <>
      <AddedLater outline={outline} place={place} />
      {openFailed && canRetry(outline, item) ? <OpenFailed /> : null}
      <Stage live={live} place={place} paths={paths} />
    </>
  );
  if (Frame === null) {
    return player;
  }
  const title = single ? outline.title : item.title;
  const lesson = playableOf(outline, item);
  // The frame shows the course's completion. The player still uses the lesson's own attempt.
  const { state, completedAt, completedDay } = outline;
  return (
    <Frame
      title={title}
      lesson={isMarkedSingle(outline) ? { ...lesson, state, completedAt, completedDay } : lesson}
      due={single ? dueOf(outline, place) : null}
      back={back}
    >
      {player}
    </Frame>
  );
}

function OpenItem(props: OpenItemProps): JSX.Element {
  const { live, place, about } = props;
  const outline = live.now;
  const { item } = place;
  const back = useBack(outline);
  const single = isSingle(outline);
  const text = about ?? item.description;
  // What is played has its title under it. What is read, or still locked, begins with it.
  const isRead = item.kind === 'page' || item.hasPage === true || item.opensAfter !== undefined;
  const title = <ItemTitle outline={outline} place={place} />;
  return (
    <Column>
      <BackLink {...back} />
      {isRead ? title : null}
      <Opened {...props} />
      <TitleRow>
        {isRead ? <span /> : title}
        {outline.available ? <Steps outline={outline} place={place} /> : null}
      </TitleRow>
      <AfterItem outline={outline} place={place} />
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
  const { coursePath } = useCalls();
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
        <Split>
          <OpenItem {...open} />
          {outline.available ? <Beside outline={outline} item={open.place.item} /> : null}
        </Split>
      )}
    </PlayedContext>
  );
}

/** One item of a course made of modules: its player, what comes next, and the whole course. */
export function ItemView(props: ItemViewProps): JSX.Element {
  const { outline: source, itemId, about = null, paths, openFailed = false } = props;
  const { coursePath } = useCalls();
  const live = useOutline(source);
  const outline = live.now;
  const place = placeOf(outline, itemId);
  if (live.midway !== null || place === null) {
    const midway = live.midway ?? GONE;
    const { title, courseId } = outline;
    const back = midway.kind === GONE.kind ? { title, href: coursePath(courseId) } : undefined;
    return <MidwayMessage {...{ midway, paths }} course={back} endsAt={source.endsAt} />;
  }
  const failed = openFailed && outline === source;
  return <ItemPage {...{ live, outline, place, about, paths }} openFailed={failed} />;
}
