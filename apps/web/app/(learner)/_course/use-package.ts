'use client';

import type { LaunchResponse } from '@open-lms/contracts';
import { useRouter } from 'next/navigation';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type Dispatch,
  type RefObject,
  type SetStateAction,
} from 'react';
import { refreshAfterChange } from '../../_update/old-page';
import {
  isTransient,
  OFFLINE,
  type ClientFailure,
  type ClientResult,
} from '../_client/learner-api';
import { answerOrder, type AnswerOrder } from '../_player/answer-order';
import { launchAlone } from '../_player/launch-alone';
import { openingOf, type PackageOpening } from '../_player/package-launch';
import { rereader, type Rereader } from '../_player/rereader';
import { useCalls } from './calls';
import type { CoverNote, LaunchProblem } from './package-copy';
import type { LivePlayable, Playable } from './use-course';

interface State {
  /** The launch that is open; null while the start button shows. */
  opening: PackageOpening | null;
  /** Counts launches, so each one gets a frame of its own. */
  run: number;
  starting: boolean;
  problem: LaunchProblem | null;
  note: CoverNote | null;
  /** The content's latest work may not have been saved when it went. */
  unsaved: boolean;
}

export interface PackageCourse {
  state: State;
  /** Launches the course. Only ever on the learner's press. */
  begin(): void;
  /** The content is gone: back to the start button. */
  stop(note: CoverNote): void;
  /** Whether the content's latest work is not saved, for what is said once it is gone. */
  setUnsaved(next: (was: boolean) => boolean): void;
  /** Reads the course again. False once it is no longer the learner's to open. */
  check(): Promise<boolean>;
  again: Rereader;
}

/** Where this page's launches stand, for what outlives a drawing of it. */
interface Marks {
  open: boolean;
  launched: boolean;
  gone: boolean;
  unsaved: boolean;
}

const COVER: State = {
  ...{ opening: null, run: 0, starting: false },
  ...{ problem: null, note: null, unsaved: false },
};
const TAKEN_OFFLINE = { code: 'course_not_published', requestId: null };
const ACCESS_ENDED = { code: 'access_ended', requestId: null };
const GONE = new Set([
  TAKEN_OFFLINE.code,
  ACCESS_ENDED.code,
  'not_enrolled',
  'not_found',
  'course_not_found',
  'deactivated',
  'company_closed',
  'company_changed',
]);
const LAST_SAVE_WITHIN_MS = 1000;

const PROBLEMS: Readonly<Record<string, LaunchProblem>> = {
  content_unavailable: 'not_set_up',
  lti_unavailable: 'tools_off',
  launch_unavailable: 'no_key',
  [OFFLINE]: 'offline',
};

const problemOf = (failure: ClientFailure): LaunchProblem | null =>
  PROBLEMS[failure.code] ?? (isTransient(failure) ? 'busy' : null);

function afterLaunch(now: State, result: ClientResult<LaunchResponse>): State {
  return result.ok
    ? { ...COVER, run: now.run + 1, opening: openingOf(result.data) }
    : { ...now, starting: false, problem: problemOf(result.failure) };
}

/** Why a course that was read can no longer be open; null while it can. */
function refusalOf(result: ClientResult<Playable>, open: boolean) {
  if (result.ok) {
    const { available, ended } = result.data;
    const closed = ended ? ACCESS_ENDED : TAKEN_OFFLINE;
    return available ? null : closed;
  }
  const { failure } = result;
  // Content saves in a way of its own, so an ended sign-in is no reason to take it away.
  const passes = isTransient(failure) || (open && !GONE.has(failure.code));
  return passes ? null : failure;
}

function useMarks() {
  const marks = useRef<Marks>({ open: false, launched: false, gone: false, unsaved: false });
  const setUnsaved = useCallback((next: (was: boolean) => boolean) => {
    marks.current.unsaved = next(marks.current.unsaved);
  }, []);
  return { marks, setUnsaved };
}

/** Reads what the content saved. It saves by itself: nothing goes through this page. */
function useReads(live: LivePlayable, marks: RefObject<Marks>, order: AnswerOrder) {
  const { read, took, fail } = live;
  const drawn = useRef(true);
  const check = useCallback(async () => {
    const isNews = order.ask();
    const result = await read();
    if (!drawn.current) {
      return true;
    }
    const refusal = refusalOf(result, marks.current.open);
    if (!isNews()) {
      return refusal === null;
    }
    if (refusal !== null) {
      marks.current.gone = true;
      fail({ ...refusal, unsaved: marks.current.unsaved });
    } else if (result.ok && result.data.attempt !== null) {
      took(result.data.attempt, ...(result.data.outline ? [result.data.outline] : []));
    }
    return refusal === null;
  }, [read, marks, took, fail, order]);
  const again = useMemo(() => rereader(check), [check]);
  useEffect(() => {
    drawn.current = true;
    return () => {
      drawn.current = false;
      again.stop();
    };
  }, [again]);
  return { check, again };
}

/** Courses, and the pages kept for Back, are read anew once the learner has left the course. */
function useStalePages(marks: RefObject<Marks>): void {
  const router = useRouter();
  useEffect(
    () => () => {
      // Its message says more than a fresh page would, so that one is left alone.
      if (marks.current.launched && !marks.current.gone) {
        setTimeout(() => refreshAfterChange(router), LAST_SAVE_WITHIN_MS);
      }
    },
    [marks, router],
  );
}

interface Stopping {
  marks: RefObject<Marks>;
  again: Rereader;
  setState: Dispatch<SetStateAction<State>>;
}

/** Back to the start button, with what is said there, once the content is gone. */
function useStop(lesson: Playable['course'], { marks, again, setState }: Stopping) {
  const { closed } = useCalls();
  return useCallback(
    (note: CoverNote) => {
      marks.current.open = false;
      const { unsaved } = marks.current;
      setState((now) => ({ ...COVER, run: now.run, note, unsaved }));
      if (note === 'closed') {
        closed?.(lesson);
      }
      again.settle();
    },
    [again, marks, closed, lesson, setState],
  );
}

/** One SCORM, cmi5 or outside tool course: its launches, and what the server says came of them. */
export function usePackage(live: LivePlayable): PackageCourse {
  const router = useRouter();
  const [state, setState] = useState(COVER);
  const { marks, setUnsaved } = useMarks();
  const busy = useRef(false);
  const [order] = useState(answerOrder);
  const { check, again } = useReads(live, marks, order);
  useStalePages(marks);
  const { at, launch, took, fail } = live;
  const launchAndShow = useCallback(async () => {
    const result = await launchAlone(at, launch);
    // A read sent before this answer came may hold how it was before the launch.
    order.ask()();
    setState((now) => afterLaunch(now, result));
    if (!result.ok) {
      return problemOf(result.failure) === null ? fail(result.failure) : undefined;
    }
    const open = openingOf(result.data) !== null;
    marks.current = { open, launched: true, gone: false, unsaved: false };
    // Another kind of content by now: the page draws the player for it.
    return open ? took(result.data.attempt) : router.refresh();
  }, [at, launch, took, fail, router, order, marks]);
  const begin = useCallback(() => {
    if (busy.current) {
      return;
    }
    busy.current = true;
    setState((now) => ({ ...now, opening: null, starting: true, problem: null, note: null }));
    void launchAndShow().finally(() => (busy.current = false));
  }, [launchAndShow]);
  const stop = useStop(live.course.course, { marks, again, setState });
  return { state, begin, stop, setUnsaved, check, again };
}
