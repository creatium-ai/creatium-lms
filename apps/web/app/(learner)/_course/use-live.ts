'use client';

import { useRouter } from 'next/navigation';
import {
  useCallback,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
  type Dispatch,
  type RefObject,
  type SetStateAction,
} from 'react';
import { refreshAfterChange } from '../../_update/old-page';
import { requestStateFocus } from '../../admin/_ui/state-focus';
import { useFreshAfterLeaving } from '../../_ui/useFreshAfterLeaving';
import { useHasLeft } from '../../_ui/useHasLeft';
import { isTransient, type ClientResult } from '../_client/learner-api';
import {
  drawn,
  drawnAnew,
  hasMoved,
  withMidway,
  withNews,
  type LiveState,
  type StateOf,
} from './live-state';
import { isForTheGuard, midwayOf, type Midway, type Refusal } from './midway';
import { createReadings, type Change, type Readings } from './readings';

export interface Live<T> {
  /** What the server last said. */
  now: T;
  /** Set once it can no longer be shown: the page becomes this message. */
  midway: Midway | null;
  change(next: Change<T>): void;
  /** Hands on the answer to a launch. One that got lost may have started it all the same. */
  launched<R>(answer: ClientResult<R>): ClientResult<R>;
  /** Reads it again. */
  refresh(): Promise<void>;
  /** A call was refused for good. */
  fail(failure: Refusal): void;
}

interface Shown<T> {
  latest: RefObject<LiveState<T>>;
  setState: Dispatch<SetStateAction<LiveState<T>>>;
  stateOf: StateOf<T>;
}

/** Drops the pages kept for Back once they say something old, also when they were drawn anew. */
function useStalePages<T>(moved: boolean, source: T): void {
  const router = useRouter();
  const drop = useEffectEvent(() => refreshAfterChange(router));
  useEffect(() => {
    if (moved) {
      drop();
    }
  }, [moved, source]);
}

/** What is on screen, for an answer that comes later. In place before any answer can come. */
function useLatest<T>(state: LiveState<T>): RefObject<LiveState<T>> {
  const latest = useRef(state);
  useLayoutEffect(() => {
    latest.current = state;
  }, [state]);
  return latest;
}

/** Puts an answer on screen. Once the learner has left, it only drops the pages kept for Back. */
function useShow<T>({ latest, setState, stateOf }: Shown<T>): (next: Change<T>) => void {
  const router = useRouter();
  const hasLeft = useHasLeft();
  return useCallback(
    (next) => {
      if (!hasLeft.current) {
        setState((held) => withNews(held, next(held.now), stateOf));
        return;
      }
      const before = stateOf(latest.current.now);
      const now = next(latest.current.now);
      latest.current = { ...latest.current, now };
      if (stateOf(now) !== before) {
        refreshAfterChange(router);
      }
    },
    [router, hasLeft, latest, setState, stateOf],
  );
}

/** Puts a message in place of the page, once it can no longer be shown. */
function useFail<T>({ setState, stateOf }: Shown<T>): (failure: Refusal) => void {
  const router = useRouter();
  const leaveStale = useFreshAfterLeaving();
  return useCallback(
    (failure) => {
      if (isForTheGuard(failure)) {
        requestStateFocus();
        router.refresh();
        return;
      }
      if (failure.refreshOnLeave) {
        leaveStale();
      }
      setState((held) => withMidway(held, midwayOf(failure), stateOf));
    },
    [router, setState, stateOf, leaveStale],
  );
}

function useLaunched() {
  const leaveStale = useFreshAfterLeaving();
  return useCallback(
    <R>(answer: ClientResult<R>): ClientResult<R> => {
      if (!answer.ok && isTransient(answer.failure)) {
        leaveStale();
      }
      return answer;
    },
    [leaveStale],
  );
}

/**
 * Reads it, once more when the page was drawn anew meanwhile: nothing tells which of the two is
 * the older one.
 */
function useReadAgain<T>(
  read: () => Promise<ClientResult<T>>,
  readings: Readings<T>,
  latest: Shown<T>['latest'],
): () => Promise<ClientResult<T> | null> {
  return useCallback(async () => {
    let source: T;
    let answer: ClientResult<T> | null;
    do {
      ({ source } = latest.current);
      answer = await readings.ask(read);
    } while (answer !== null && latest.current.source !== source);
    return answer;
  }, [read, readings, latest]);
}

/**
 * Something of the learner's on screen. All it shows comes from the server's answers. `stateOf`
 * says what other pages show of it too: when that changes, the pages kept for Back are dropped.
 */
export function useLive<T>(
  source: T,
  read: () => Promise<ClientResult<T>>,
  stateOf: StateOf<T>,
): Live<T> {
  const [state, setState] = useState(() => drawn(source));
  if (state.source !== source) {
    setState(drawnAnew(state, source, stateOf));
  }
  const { now, midway } = state;
  useStalePages(hasMoved(state, stateOf), state.source);
  const shown = { latest: useLatest(state), setState, stateOf };
  const [readings] = useState(() => createReadings<T>());
  const show = useShow(shown);
  const change = useCallback(
    (next: Change<T>) => {
      readings.came(next);
      show(next);
    },
    [readings, show],
  );
  const launched = useLaunched();
  const fail = useFail(shown);
  const ask = useReadAgain(read, readings, shown.latest);
  const refresh = useCallback(async () => {
    const answer = await ask();
    if (answer?.ok) {
      show(() => answer.data);
    } else if (answer !== null && !isTransient(answer.failure)) {
      fail(answer.failure);
    }
  }, [ask, show, fail]);
  return { now, midway, change, launched, refresh, fail };
}
