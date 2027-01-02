import type { AttemptProgress } from '@open-lms/contracts';
import { useCallback, useEffectEvent, useRef, useState, type RefObject } from 'react';
import type { ClientResult } from '../_client/learner-api';
import type { ReporterView, Stopped } from '../_player/reporter';
import type { SessionFlags, SessionHooks, VideoSession } from '../_player/session-types';
import { isForTheGuard } from './midway';
import type { LivePlayable, Playable } from './use-course';

const ACCESS_REFUSED = new Set([
  'access_ended',
  'not_enrolled',
  'course_not_published',
  'not_found',
]);

function accessRefusal(answer: ClientResult<Playable>): Stopped | null {
  if (answer.ok) {
    return answer.data.ended ? { code: 'access_ended', requestId: null } : null;
  }
  const failure = answer.failure;
  return ACCESS_REFUSED.has(failure.code) || isForTheGuard(failure) ? failure : null;
}

function currentAttempt(answer: ClientResult<Playable>, id: string, attemptId: string) {
  if (!answer.ok || !answer.data.available || answer.data.course.id !== id) {
    return null;
  }
  const { attempt } = answer.data;
  return attempt?.attemptId === attemptId ? attempt : null;
}

function missedProgress({ retrying, waiting }: ReporterView): true | undefined {
  return retrying || waiting || undefined;
}

/** The existing read on return can catch lost access even when a paused player has nothing to save. */
export function useVideoReturn(
  live: LivePlayable,
  session: RefObject<VideoSession | null>,
  latest: RefObject<ReporterView>,
  flag: SessionHooks['flag'],
) {
  const turn = useRef(0);
  const denied = useRef<VideoSession | null>(null);
  const total = useEffectEvent(async (): Promise<number | null> => {
    const mine = ++turn.current;
    const player = session.current;
    const before = latest.current.server;
    const answer = await live.read();
    if (player === null || session.current !== player || mine !== turn.current) {
      return null;
    }
    const stopped = accessRefusal(answer);
    if (stopped) {
      if (latest.current.server === before) {
        denied.current = player;
        flag({ refused: { ...stopped, unsaved: missedProgress(latest.current) } });
      }
      return null;
    }
    const attempt = currentAttempt(answer, live.course.course.id, before.attemptId);
    if (!attempt) {
      return null;
    }
    player.confirm(attempt);
    return attempt.timeSpentSeconds;
  });
  return { total, denied };
}

const NO_FLAGS: SessionFlags = {
  ended: false,
  fast: false,
  slow: false,
  broken: null,
  refused: null,
  replacedBy: null,
};

/** The flags with `next` laid over them; the same object when nothing changed. */
function merged(now: SessionFlags, next: Partial<SessionFlags>): SessionFlags {
  const after = { ...now, ...next };
  const same = (Object.keys(after) as (keyof SessionFlags)[]).every(
    (key) => after[key] === now[key],
  );
  return same ? now : after;
}

export function useSessionFlags(): [SessionFlags, SessionHooks['flag']] {
  const [flags, setFlags] = useState(NO_FLAGS);
  const flag = useCallback<SessionHooks['flag']>(
    (next) => setFlags((now) => merged(now, next)),
    [],
  );
  return [flags, flag];
}

export function useReporterView(attempt: AttemptProgress) {
  const [view, showView] = useState<ReporterView>(() => ({
    server: attempt,
    retrying: false,
    waiting: false,
    stopped: null,
  }));
  const latest = useRef(view);
  const setView = useCallback((answer: ReporterView) => {
    latest.current = answer;
    showView(answer);
  }, []);
  return [view, setView, latest] as const;
}
