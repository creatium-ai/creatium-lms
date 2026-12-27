'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { UNSURE_MESSAGE } from '../_ui/lost-answer';
import { useFreshAfterLeaving } from '../_ui/useFreshAfterLeaving';
import { disconnectGoogleAction, type Disconnected } from './actions';

export const GOOGLE_COPY = {
  name: 'Google',
  connected: 'Connected',
  notConnected: 'Not connected',
  disconnect: 'Disconnect',
  disconnectLabel: 'Disconnect Google',
  title: 'Disconnect Google?',
  message:
    'You can still sign in with your email. Signing in again with “Continue with Google” reconnects your Google account.',
  done: 'Google is disconnected.',
} as const;

const PROBLEMS = {
  failed: 'It did not work this time. Try again in a moment.',
  unreachable: UNSURE_MESSAGE,
} as const;
type Problem = keyof typeof PROBLEMS;
const LOST: Disconnected = { kind: 'unreachable' };

/** The link between Google and the person's account, and the question before it ends. */
export function useGoogleLink() {
  const router = useRouter();
  const status = useRef<HTMLSpanElement>(null);
  const sending = useRef(false);
  const leaveStale = useFreshAfterLeaving();
  const [state, setState] = useState<'connected' | 'asked' | 'busy' | 'gone' | Problem>(
    'connected',
  );
  useEffect(() => {
    if (state === 'gone') {
      status.current?.focus();
    }
  }, [state]);
  const leave = async (): Promise<void> => {
    if (sending.current) {
      return;
    }
    sending.current = true;
    setState('busy');
    const { kind } = await disconnectGoogleAction().catch((): Disconnected => LOST);
    sending.current = false;
    setState(kind === 'done' ? 'gone' : kind);
    if (kind === 'done') {
      router.refresh();
    } else if (kind === 'unreachable') {
      leaveStale();
    }
  };
  return {
    status,
    connected: state !== 'gone',
    asked: state === 'asked' || state === 'busy',
    busy: state === 'busy',
    /** Why it may still be connected. Null while nothing went wrong. */
    problem: state === 'failed' || state === 'unreachable' ? PROBLEMS[state] : null,
    ask: () => setState('asked'),
    close: () => setState('connected'),
    leave,
  };
}
export type GoogleLinkState = ReturnType<typeof useGoogleLink>;
