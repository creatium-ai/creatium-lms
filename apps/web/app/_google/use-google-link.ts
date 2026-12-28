'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { useFreshAfterLeaving } from '../_ui/useFreshAfterLeaving';
import { disconnectGoogleAction, type GoogleDisconnect } from './actions';
import { refreshAfterChange } from '../_update/old-page';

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
  failed: 'It did not work this time. Try again in a moment.',
  unanswered: 'We could not confirm whether Google was disconnected. Reopen settings to check.',
} as const;

type LinkState = 'connected' | 'asked' | 'busy' | GoogleDisconnect;

/** The link between Google and the person's account, and the question before it ends. */
export function useGoogleLink() {
  const router = useRouter();
  const leaveStale = useFreshAfterLeaving();
  const status = useRef<HTMLSpanElement>(null);
  const sending = useRef(false);
  const [state, setState] = useState<LinkState>('connected');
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
    const result = await disconnectGoogleAction().catch(() => 'unanswered' as const);
    sending.current = false;
    setState(result);
    if (result === 'gone') {
      refreshAfterChange(router);
    } else if (result === 'unanswered') {
      leaveStale();
    }
  };
  return {
    status,
    connected: state !== 'gone',
    asked: state === 'asked' || state === 'busy',
    busy: state === 'busy',
    unanswered: state === 'unanswered',
    message: state === 'failed' || state === 'unanswered' ? GOOGLE_COPY[state] : null,
    ask: () => setState('asked'),
    close: () => setState('connected'),
    leave: () => void leave(),
  };
}
export type GoogleLinkState = ReturnType<typeof useGoogleLink>;
