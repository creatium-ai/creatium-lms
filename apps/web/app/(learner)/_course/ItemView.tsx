'use client';

import { Notice } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import type { MyItem, MyOutline } from '../../_api/my-outline';
import type { AuthPaths } from '../../admin/_ui/StateActions';
import { durationText, itemLabel } from '../_courses/course-row';
import { coursePath } from '../_ui/routes';
import { AfterItem, Steps } from './AfterItem';
import { BackLink, MidwayMessage, OpenFailed } from './CourseParts';
import { Description, Title, TitleRow } from './CourseView.styles';
import { useIsPlain } from './look';
import { isSingle, itemsOf, placeOf, type Place } from './outline-model';
import { Outcomes } from './Outcomes';
import { Outline } from './Outline';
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

/** Under the title: where it is in the course. Alone or in a plain list, what it is. */
function Where({ outline, place: { item } }: { outline: MyOutline; place: Place }): JSX.Element {
  const isPlain = useIsPlain();
  const all = itemsOf(outline);
  if (isPlain || all.length === 1) {
    const facts = [itemLabel(item), durationText(item.durationSeconds)];
    return <p>{facts.filter(Boolean).join(' · ')}</p>;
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

interface OpenItemProps extends Pick<ItemViewProps, 'paths'> {
  live: Live<MyOutline>;
  place: Place;
  about: string | null;
  openFailed: boolean;
}

function OpenItem({ live, place, about, paths, openFailed }: OpenItemProps): JSX.Element {
  const outline = live.now;
  const { item } = place;
  const single = isSingle(outline);
  const played = useItem(live, item);
  const Player = PLAYERS[item.kind];
  const text = about ?? item.description;
  // What is played has its title under it. What is read begins with it.
  const isRead = item.kind === 'page';
  const title = <ItemTitle outline={outline} place={place} />;
  return (
    <Column>
      {single ? <BackLink /> : <BackLink {...linkTo(outline)} />}
      <AddedLater outline={outline} place={place} />
      {openFailed ? <OpenFailed /> : null}
      {isRead ? title : null}
      {outline.available ? (
        <Player live={played} paths={paths} />
      ) : (
        <Notice tone="neutral">This course is no longer available.</Notice>
      )}
      <TitleRow>
        {isRead ? <span /> : title}
        <Steps outline={outline} place={place} />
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
function Beside({ outline, item }: { outline: MyOutline; item: MyItem }): JSX.Element | null {
  const isPlain = useIsPlain();
  const { title, courseId } = outline;
  if (isSingle(outline)) {
    return isPlain ? null : <OneLesson lesson={{ ...item, title }} href={coursePath(courseId)} />;
  }
  const List = isPlain ? Outline : Curriculum;
  return <List outline={outline} currentId={item.id} />;
}

/** The player and its title, with the whole course beside them. */
function ItemPage({ outline, ...open }: ItemPageProps): JSX.Element {
  const single = isSingle(outline);
  return (
    <PlayedContext value={single ? 'course' : 'item'}>
      <Split>
        <OpenItem {...open} />
        <Beside outline={outline} item={open.place.item} />
      </Split>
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
