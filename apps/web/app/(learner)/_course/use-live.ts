'use client';

import { useRouter } from 'next/navigation';
import {
  useCallback,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  type Dispatch,
  type SetStateAction,
} from 'react';
import { requestStateFocus } from '../../admin/_ui/state-focus';
import { useFreshAfterLeaving } from '../../_ui/useFreshAfterLeaving';
import { useHasLeft } from '../../_ui/useHasLeft';
import { isTransient, type ClientFailure, type ClientResult } from '../_client/learner-api';
import type { MessageKind } from '../_ui/state-copy';
import { createReadings, type Change } from './readings';

export interface Midway {
  kind: MessageKind;
  requestId: string | null;
}

export type Refusal = Pick<ClientFailure, 'code' | 'requestId'>;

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

// These are about the person, not the course: the page guard draws them.
const FOR_THE_GUARD = new Set([
  'company_closed',
  'company_changed',
  'deactivated',
  'not_registered',
  'email_not_verified',
]);
const MIDWAY: Readonly<Record<string, MessageKind>> = {
  unauthenticated: 'signed_out_midway',
  not_enrolled: 'unenrolled_midway',
  course_not_published: 'unpublished_midway',
  access_ended: 'access_ended',
  not_found: 'course_not_found',
  item_not_found: 'item_not_found',
};

interface State<T> {
  source: T;
  now: T;
  midway: Midway | null;
}

interface Shown<T> {
  state: State<T>;
  setState: Dispatch<SetStateAction<State<T>>>;
  stateOf: (now: T) => string;
}

const start = <T>(source: T): State<T> => ({ source, now: source, midway: null });

function midwayOf({ code, requestId }: Refusal): Midway {
  const kind = MIDWAY[code];
  return kind ? { kind, requestId: null } : { kind: 'error_midway', requestId };
}

/** Drops the pages kept for Back once they say something old. */
function useStalePages(moved: boolean): void {
  const router = useRouter();
  const drop = useEffectEvent(() => router.refresh());
  useEffect(() => {
    if (moved) {
      drop();
    }
  }, [moved]);
}

/** Puts an answer on screen. Once the learner has left, it only drops the pages kept for Back. */
function useShow<T>({ state, setState, stateOf }: Shown<T>): (next: Change<T>) => void {
  const router = useRouter();
  const hasLeft = useHasLeft();
  const { now } = state;
  const latest = useRef(now);
  useEffect(() => {
    latest.current = now;
  }, [now]);
  return useCallback(
    (next) => {
      if (!hasLeft.current) {
        setState((held) => ({ ...held, now: next(held.now) }));
        return;
      }
      const before = stateOf(latest.current);
      latest.current = next(latest.current);
      if (stateOf(latest.current) !== before) {
        router.refresh();
      }
    },
    [router, hasLeft, setState, stateOf],
  );
}

/** Puts a message in place of the page, once it can no longer be shown. */
function useFail<T>(setState: Shown<T>['setState']): (failure: Refusal) => void {
  const router = useRouter();
  return useCallback(
    (failure) => {
      if (FOR_THE_GUARD.has(failure.code)) {
        requestStateFocus();
        router.refresh();
        return;
      }
      setState((held) => ({ ...held, midway: midwayOf(failure) }));
    },
    [router, setState],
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
 * Something of the learner's on screen. All it shows comes from the server's answers. `stateOf`
 * says what other pages show of it too: when that changes, the pages kept for Back are dropped.
 */
export function useLive<T>(
  source: T,
  read: () => Promise<ClientResult<T>>,
  stateOf: (now: T) => string,
): Live<T> {
  const [state, setState] = useState(() => start(source));
  if (state.source !== source) {
    setState(start(source));
  }
  const { now, midway } = state;
  useStalePages(stateOf(now) !== stateOf(source));
  const [readings] = useState(() => createReadings<T>());
  const show = useShow({ state, setState, stateOf });
  const change = useCallback(
    (next: Change<T>) => {
      readings.came(next);
      show(next);
    },
    [readings, show],
  );
  const launched = useLaunched();
  const fail = useFail(setState);
  const refresh = useCallback(async () => {
    const answer = await readings.ask(read);
    if (answer?.ok) {
      show(() => answer.data);
    } else if (answer !== null && !isTransient(answer.failure)) {
      fail(answer.failure);
    }
  }, [read, readings, show, fail]);
  return { now, midway, change, launched, refresh, fail };
}
