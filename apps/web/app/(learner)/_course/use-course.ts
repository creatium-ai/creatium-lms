'use client';

import type { AttemptProgress, LaunchResponse, LinkOpening } from '@open-lms/contracts';
import { useCallback } from 'react';
import type { LinkShown } from '../../_api/link-activity';
import type { MyOutline } from '../../_api/my-outline';
import type { MyCourse } from '../../_api/my-course';
import { shareSoFar } from '../../admin/_ui/percent';
import { launch, readCourse, type ClientResult } from '../_client/learner-api';
import { coverOf } from '../_courses/cover';
import { movedOn } from './moved-on';
import type { Midway, Refusal } from './midway';
import { useLive } from './use-live';

/** What a player plays: a whole course, or one item of a course made of several. */
export type Playable = Pick<
  MyCourse,
  | 'state'
  | 'renewing'
  | 'available'
  | 'completedAt'
  | 'completedDay'
  | 'attempt'
  | 'endsAt'
  | 'ended'
> & {
  outline?: MyOutline;
  /** Only a link that is an item says what it is and where it opens. */
  course: Omit<MyCourse['course'], 'objectives' | 'coverPhoto' | 'coverVersion'> & LinkShown;
};

/** How far, 0 to 1. Only what is completed is at 1, also at a part of it, such as half a video. */
export const shareOf = ({ state, attempt }: Pick<Playable, 'state' | 'attempt'>): number =>
  state === 'completed' ? 1 : shareSoFar(attempt?.progress ?? 0);

export interface LivePlayable {
  /** It, as the server last described it. */
  course: Playable;
  /** The address of its course's picture. */
  picture: string;
  /** Its address under `/me/courses/`. It also names it between the tabs of this browser. */
  at: string;
  /**
   * Starts it or carries on with it. Only ever on the learner's press. Said where it is about to
   * open, it is refused as a `conflict` once its author chose another place.
   */
  launch(openIn?: LinkOpening): Promise<ClientResult<LaunchResponse>>;
  /** Reads it, and changes nothing here. */
  read(): Promise<ClientResult<Playable>>;
  /** Takes the server's answer about the attempt, from a launch, a report or a confirmation. */
  took(attempt: AttemptProgress, outline?: MyOutline): void;
  /** Reads it again, and shows what came. */
  refresh(): Promise<void>;
  /** A call was refused for good. */
  fail(failure: Refusal): void;
}

export interface LiveCourse extends LivePlayable {
  /** Set once the course can no longer be shown: the page becomes this message. */
  midway: Midway | null;
}

function withAttempt(course: MyCourse, attempt: AttemptProgress): MyCourse {
  const completedAt = course.completedAt ?? attempt.completedAt;
  // Taken again for a new certificate, it keeps its first day but is done only once this is.
  const isDone = (course.renewing ? attempt.completedAt : completedAt) !== null;
  return {
    ...course,
    course: movedOn(course.course),
    attempt,
    completedAt,
    renewing: course.renewing && !isDone,
    state: isDone ? 'completed' : 'in_progress',
  };
}

const stateOf = (course: MyCourse): string => course.state;

/** One course on screen. Everything it shows comes from the server's answers, never from here. */
export function useCourse(source: MyCourse): LiveCourse {
  const at = source.course.id;
  const read = useCallback(() => readCourse(at), [at]);
  const { now, midway, change, launched, refresh, fail } = useLive(source, read, stateOf);
  const start = useCallback(async () => launched(await launch(at)), [at, launched]);
  const took = useCallback(
    (attempt: AttemptProgress) => change((course) => withAttempt(course, attempt)),
    [change],
  );
  const picture = coverOf(now.course);
  return { course: now, picture, at, launch: start, read, midway, took, refresh, fail };
}
