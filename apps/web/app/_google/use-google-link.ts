'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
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

type LinkStatus = 'connected' | GoogleDisconnect;
type DialogState = 'closed' | 'asked' | 'busy';

/** Keep the last answer while asking again. A new link read from the server takes its place. */
function useLinkStatus(seen?: string) {
  const [previous, setPrevious] = useState(seen);
  const [state, setState] = useState<LinkStatus>('connected');
  const [dialog, setDialog] = useState<DialogState>('closed');
  if (seen !== previous) {
    setPrevious(seen);
    setDialog('closed');
    if (seen) {
      setState('connected');
    }
  }
  const version = useRef(0);
  useLayoutEffect(() => {
    version.current += 1;
  }, [seen]);
  return { state, setState, dialog, setDialog, version };
}

function useCompletionFocus(state: LinkStatus) {
  const status = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (state === 'gone') {
      status.current?.focus();
    }
  }, [state]);
  return status;
}

/** The link between Google and the person's account, and the question before it ends. */
export function useGoogleLink(seen?: string) {
  const router = useRouter();
  const leaveStale = useFreshAfterLeaving();
  const sending = useRef<number | null>(null);
  const { state, setState, dialog, setDialog, version } = useLinkStatus(seen);
  const status = useCompletionFocus(state);
  const leave = async (): Promise<void> => {
    const sentFor = version.current;
    if (!seen || sending.current === sentFor) {
      return;
    }
    sending.current = sentFor;
    setDialog('busy');
    const result = await disconnectGoogleAction(seen).catch(() => 'unanswered' as const);
    if (sentFor !== version.current) {
      return;
    }
    sending.current = null;
    setDialog('closed');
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
    asked: dialog !== 'closed',
    busy: dialog === 'busy',
    unanswered: state === 'unanswered',
    message: state === 'failed' || state === 'unanswered' ? GOOGLE_COPY[state] : null,
    ask: () => setDialog('asked'),
    close: () => setDialog('closed'),
    leave: () => void leave(),
  };
}
export type GoogleLinkState = ReturnType<typeof useGoogleLink>;
