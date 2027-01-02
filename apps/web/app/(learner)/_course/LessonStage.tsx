'use client';

import { useState, type JSX } from 'react';
import type { MyOutline } from '../../_api/my-outline';
import type { AuthPaths } from '../../admin/_ui/StateActions';
import { useCalls } from './calls';
import { ClosedNotice } from './ClosedNotice';
import { Lines, Panel } from './CourseView.styles';
import { Focused } from './Focused';
import { LessonMark } from './LessonMark';
import { LockedLesson } from './LockedLesson';
import type { Place } from './outline-model';
import { OpenedPlayer } from './players';
import type { LivePlayable, Playable } from './use-course';
import { useItem } from './use-item';
import type { Live } from './use-live';

export interface StageProps {
  live: Live<MyOutline>;
  place: Place;
  paths: AuthPaths;
}

function NotHere({ course, why }: { course: Playable; why: string }): JSX.Element {
  return (
    <Panel>
      <LessonMark course={course} plain={course.course.title} />
      <Lines>
        <p>{why}</p>
      </Lines>
    </Panel>
  );
}

function OpenStage({ place, played, paths }: Omit<StageProps, 'live'> & { played: LivePlayable }) {
  const { item } = place;
  const why = useCalls().whyNotHere?.(item);
  if (why) {
    return <NotHere course={played.course} why={why} />;
  }
  return <OpenedPlayer key={`${item.id}:${item.kind}`} item={item} live={played} paths={paths} />;
}

/** The player of the lesson, or why there is none to show. */
export function LessonStage({ live, place, paths }: StageProps): JSX.Element {
  const { openAnyway } = useCalls();
  const [isOpenedAnyway, setOpenedAnyway] = useState(false);
  const outline = live.now;
  const { item } = place;
  const played = useItem(live, item);
  if (!outline.available) {
    return <ClosedNotice endsAt={outline.endsAt} ended={outline.ended} />;
  }
  if (item.opensAfter) {
    const open =
      openAnyway &&
      (() => {
        setOpenedAnyway(true);
        live.change(openAnyway(item.id));
      });
    const { title, ...rest } = item.opensAfter;
    const { condition, alternatives, opensAt } = rest;
    const why = { after: title, condition, alternatives, opensAt };
    return <LockedLesson outline={outline} {...why} onOpenAnyway={open} />;
  }
  const stage = <OpenStage {...{ place, played, paths }} />;
  // The button that was pressed has gone: what took its place takes the focus.
  return isOpenedAnyway ? <Focused>{stage}</Focused> : stage;
}
