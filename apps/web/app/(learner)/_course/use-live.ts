'use client';

import { useRouter } from 'next/navigation';
import {
  useCallback,
  useEffect,
  useEffectEvent,
  useState,
  type Dispatch,
  type SetStateAction,
} from 'react';
import { requestStateFocus } from '../../admin/_ui/state-focus';
import { useFreshAfterLeaving } from '../../_ui/useFreshAfterLeaving';
import { useHasLeft } from '../../_ui/useHasLeft';
import { isTransient, type ClientFailure, type ClientResult } from '../_client/learner-api';
import { answerOrder, type AnswerOrder } from '../_player/answer-order';
import type { MessageKind } from '../_ui/state-copy';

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
  change(next: (now: T) => T): void;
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

/** Puts an answer on screen, or drops the pages kept for Back when the learner has left. */
function useChange<T>(setState: Dispatch<SetStateAction<State<T>>>, order: AnswerOrder) {
  const router = useRouter();
  const hasLeft = useHasLeft();
  return useCallback(
    (next: (now: T) => T) => {
      if (hasLeft.current) {
        router.refresh();
        return;
      }
      // What was asked before this came is older.
      order.ask()();
      setState((held) => ({ ...held, now: next(held.now) }));
    },
    [router, hasLeft, order, setState],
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
  const router = useRouter();
  const [state, setState] = useState(() => start(source));
  if (state.source !== source) {
    setState(start(source));
  }
  const { now, midway } = state;
  useStalePages(stateOf(now) !== stateOf(source));
  const [order] = useState(answerOrder);
  const change = useChange(setState, order);
  const launched = useLaunched();
  const fail = useCallback(
    (failure: Refusal) => {
      if (FOR_THE_GUARD.has(failure.code)) {
        requestStateFocus();
        router.refresh();
        return;
      }
      setState((held) => ({ ...held, midway: midwayOf(failure) }));
    },
    [router],
  );
  const refresh = useCallback(async () => {
    const isNews = order.ask();
    const result = await read();
    if (!isNews()) {
      return;
    }
    if (result.ok) {
      change(() => result.data);
    } else if (!isTransient(result.failure)) {
      fail(result.failure);
    }
  }, [read, change, fail, order]);
  return { now, midway, change, launched, refresh, fail };
}
