'use client';

import { Notice } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import type { MyItem, MyOutline } from '../../_api/my-outline';
import type { AuthPaths } from '../../admin/_ui/StateActions';
import { durationText, itemLabel } from '../_courses/course-row';
import { AndDueDay } from '../_courses/DueDay';
import { dueOfCourse } from '../_courses/path-groups';
import { SurveyCard } from '../_survey/SurveyCard';
import { coursePath, MY_COURSES_PATH, MY_COURSES_TITLE } from '../_ui/routes';
import { AfterItem, allDone, Steps } from './AfterItem';
import { BackLink, MidwayMessage, OpenFailed } from './CourseParts';
import { Description, Title, TitleRow } from './CourseView.styles';
import { useLessonFrame } from './look';
import { isSingle, itemsOf, placeOf, type Place } from './outline-model';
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

/** For a course of one lesson: with that done, the course is, also before the server is asked again. */
const dueOf = (outline: MyOutline, { item }: Place) =>
  dueOfCourse(outline, [outline.state, item.state].includes('completed'));
const linkTo = ({ title, courseId }: MyOutline) => ({ title, href: coursePath(courseId) });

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
      </p>
    );
  }
  return (
    <p>
      <span data-wide>
        <b>{outline.title}</b>
        {' · '}
      </span>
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

const ItemTitle = ({ outline, place }: { outline: MyOutline; place: Place }): JSX.Element => (
  <Title>
    <h1>{isSingle(outline) ? outline.title : place.item.title}</h1>
    <Where outline={outline} place={place} />
  </Title>
);

/** What the course asks, on the page of a lesson that is done, once all of them are. */
const Survey = ({ outline, place }: { outline: MyOutline; place: Place }): JSX.Element => (
  <SurveyCard
    courseId={outline.courseId}
    isDone={place.item.state === 'completed' && allDone(outline)}
  />
);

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
    <Frame
      title={title}
      lesson={played.course}
      due={single ? dueOf(outline, place) : null}
      back={single ? TO_COURSES : linkTo(outline)}
      after={<Survey outline={outline} place={place} />}
    >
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
  // What is played has its title under it. What is read begins with it.
  const isRead = item.kind === 'page';
  const title = <ItemTitle outline={outline} place={place} />;
  return (
    <Column>
      {single ? <BackLink /> : <BackLink {...linkTo(outline)} />}
      {isRead ? title : null}
      <Opened {...props} />
      <TitleRow>
        {isRead ? <span /> : title}
        {outline.available ? <Steps outline={outline} place={place} /> : null}
      </TitleRow>
      <AfterItem outline={outline} place={place} />
      <Survey outline={outline} place={place} />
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
