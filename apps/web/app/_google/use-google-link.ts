'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { refreshAfterChange } from '../_update/old-page';
import { disconnectGoogleAction } from './actions';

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
} as const;

/** The link between Google and the person's account, and the question before it ends. */
export function useGoogleLink() {
  const router = useRouter();
  const status = useRef<HTMLSpanElement>(null);
  const sending = useRef(false);
  const [state, setState] = useState<'connected' | 'asked' | 'busy' | 'failed' | 'gone'>(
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
    const isGone = await disconnectGoogleAction().catch(() => false);
    sending.current = false;
    setState(isGone ? 'gone' : 'failed');
    if (isGone) {
      refreshAfterChange(router);
    }
  };
  return {
    status,
    connected: state !== 'gone',
    asked: state === 'asked' || state === 'busy',
    busy: state === 'busy',
    failed: state === 'failed',
    ask: () => setState('asked'),
    close: () => setState('connected'),
    leave: () => void leave(),
  };
}
export type GoogleLinkState = ReturnType<typeof useGoogleLink>;
