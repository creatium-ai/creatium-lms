'use client';

import { useEffect, useRef, useState } from 'react';
import { hearAnswer, type CloudAnswer } from '../../../../_cloud-file/answer';
import { refusalText } from '../_lesson-file/refusals';
import { openFiles, startSignIn, type CloudPick, type CloudSource } from './cloud-api';
import { CLOUD_COPY as C } from './cloud-copy';

export type CloudView =
  | { kind: 'closed' }
  /** The person is at the provider, in a window of its own. */
  | { kind: 'waiting'; source: CloudSource }
  | { kind: 'list'; source: CloudSource; ticket: string };

interface CloudPickOptions {
  onPick: (pick: CloudPick) => void;
  /** Why the last file was not taken is over. */
  onStart: () => void;
}

const CLOSED: CloudView = { kind: 'closed' };

/** Sends the new window to the provider, and waits for what it comes back with. */
async function signIn(
  { provider }: CloudSource,
  popup: Window,
  signal: AbortSignal,
): Promise<CloudAnswer | string | null> {
  const started = await startSignIn(provider);
  if (!started.ok) {
    return refusalText(started);
  }
  if (signal.aborted) {
    return null;
  }
  const { url } = started.data;
  const answer = hearAnswer(new URL(url).searchParams.get('state') ?? '', signal);
  popup.location.replace(url);
  return answer;
}

/** What the answer opens: a pick, a list to pick from, or why it is neither. */
async function opened(source: CloudSource, answer: CloudAnswer): Promise<CloudPick | string> {
  const { state, code, fileId, refused } = answer;
  if (refused || !code) {
    return C.refused(source.name);
  }
  if (!source.listed && !fileId) {
    return C.nothing;
  }
  const open = await openFiles({ state, code });
  return open.ok
    ? { from: source.name, ticket: open.data.ticket, fileId, fileName: null }
    : refusalText(open);
}

/** A window that the provider's page gets no hold on ours from. Null when the browser blocks it. */
function newWindow(): Window | null {
  const popup = window.open('about:blank', '_blank');
  if (popup) {
    popup.opener = null;
  }
  return popup;
}

/** From the sign-in to what it opens. The window goes as soon as it has answered. */
async function wentTo(source: CloudSource, popup: Window, signal: AbortSignal) {
  const answer = await signIn(source, popup, signal);
  popup.close();
  return answer === null || typeof answer === 'string' ? answer : opened(source, answer);
}

/** Picking a file elsewhere: signing in for it, and choosing it there or in our list. */
export function useCloudPick({ onPick, onStart }: CloudPickOptions) {
  const [view, setView] = useState<CloudView>(CLOSED);
  const [problem, setProblem] = useState<string | null>(null);
  const current = useRef<AbortController | null>(null);
  useEffect(() => () => current.current?.abort(), []);

  const end = (why: string | null = null) => {
    current.current?.abort();
    setView(CLOSED);
    setProblem(why);
  };

  const go = async (source: CloudSource, popup: Window, signal: AbortSignal) => {
    const result = await wentTo(source, popup, signal);
    if (signal.aborted || result === null) {
      return;
    }
    if (typeof result === 'string') {
      end(result);
    } else if (source.listed) {
      setView({ kind: 'list', source, ticket: result.ticket });
    } else {
      onPick(result);
    }
  };

  /** Only straight from a press: a browser blocks a window that opens by itself. */
  const start = (source: CloudSource) => {
    onStart();
    setProblem(null);
    const popup = newWindow();
    if (!popup) {
      setProblem(C.blocked);
      return;
    }
    current.current?.abort();
    const mine = new AbortController();
    current.current = mine;
    mine.signal.addEventListener('abort', () => popup.close(), { once: true });
    setView({ kind: 'waiting', source });
    void go(source, popup, mine.signal);
  };
  return { view, problem, start, cancel: () => end(), pick: onPick };
}

export type CloudPicking = ReturnType<typeof useCloudPick>;
