'use client';

import { useEffect, useRef, useState } from 'react';
import { hearAnswer, type CloudAnswer } from '../../../../_cloud-file/answer';
import { refusalText } from '../_lesson-file/refusals';
import { LESSON_CLOUD, type CloudApi, type CloudPick, type CloudSource } from './cloud-api';
import { CLOUD_COPY as C } from './cloud-copy';
import { keptSignIn, type KeptSignIn } from './kept-sign-in';

export type CloudView =
  | { kind: 'closed' }
  /** The person is at the provider, in a window of its own. */
  | { kind: 'waiting'; source: CloudSource }
  | { kind: 'list'; source: CloudSource; ticket: string };

interface CloudPickOptions {
  /** Left out, the file is for a lesson. */
  api?: CloudApi;
  onPick: (pick: CloudPick) => void;
  /** Why the last file was not taken is over. */
  onStart: () => void;
}

const CLOSED: CloudView = { kind: 'closed' };

/** One way to a provider and back. */
interface Trip {
  api: CloudApi;
  source: CloudSource;
  popup: Window;
  signal: AbortSignal;
  kept: KeptSignIn;
}

/** Sends the new window to the provider, and waits for what it comes back with. */
async function signIn({
  api,
  source: { provider },
  popup,
  signal,
  kept,
}: Trip): Promise<CloudAnswer | string | null> {
  const started = await api.startSignIn(provider);
  if (!started.ok) {
    return refusalText(started);
  }
  const { url } = started.data;
  const state = new URL(url).searchParams.get('state') ?? '';
  kept.hold(state);
  if (signal.aborted) {
    return null;
  }
  const answer = hearAnswer(state, signal);
  popup.location.replace(url);
  return answer;
}

/** What the answer opens: a pick, a list to pick from, or why it is neither. */
async function opened(
  { api, source, kept }: Trip,
  answer: CloudAnswer,
): Promise<CloudPick | string> {
  const { state, code, fileId, refused } = answer;
  if (refused || !code) {
    return C.refused(source.name);
  }
  if (!source.listed && !fileId) {
    return C.nothing;
  }
  const open = await api.openFiles({ state, code });
  if (!open.ok) {
    return refusalText(open);
  }
  const { ticket } = open.data;
  kept.hold(ticket);
  return { from: source.name, ticket, fileId, fileName: null };
}

/** A window that the provider's page gets no hold on ours from. Null when the browser blocks it. */
function newWindow(): Window | null {
  const popup = window.open('about:blank', '_blank');
  if (popup) {
    popup.opener = null;
  }
  return popup;
}

/** From the sign-in to what it opens, or null once it was left. The window goes with the answer. */
async function wentTo(trip: Trip) {
  const answer = await signIn(trip);
  trip.popup.close();
  const result =
    answer === null || typeof answer === 'string' ? answer : await opened(trip, answer);
  return trip.signal.aborted ? null : result;
}

/** A way there that `leave` ends: the window goes, and nothing of the sign-in stays. */
function setOut(api: CloudApi, source: CloudSource, popup: Window): Trip & { leave: () => void } {
  const mine = new AbortController();
  const { signal } = mine;
  signal.addEventListener('abort', () => popup.close(), { once: true });
  const kept = keptSignIn(signal, api.closeFiles);
  return { api, source, popup, signal, kept, leave: () => mine.abort() };
}

/** Picking a file elsewhere: signing in for it, and choosing it there or in our list. */
export function useCloudPick({ api = LESSON_CLOUD, onPick, onStart }: CloudPickOptions) {
  const [view, setView] = useState<CloudView>(CLOSED);
  const [problem, setProblem] = useState<string | null>(null);
  const current = useRef<ReturnType<typeof setOut> | null>(null);
  useEffect(() => () => current.current?.leave(), []);

  const end = (why: string | null = null) => {
    current.current?.leave();
    setView(CLOSED);
    setProblem(why);
  };

  const pick = (picked: CloudPick) => {
    current.current?.kept.handOver();
    onPick(picked);
  };

  const go = async (trip: Trip) => {
    const { source } = trip;
    const result = await wentTo(trip);
    if (typeof result === 'string') {
      end(result);
    } else if (result && source.listed) {
      setView({ kind: 'list', source, ticket: result.ticket });
    } else if (result) {
      pick(result);
    }
  };

  /** Only straight from a press: a browser blocks a window that opens by itself. */
  const start = (source: CloudSource) => {
    onStart();
    const popup = newWindow();
    setProblem(popup ? null : C.blocked);
    if (!popup) {
      return;
    }
    current.current?.leave();
    current.current = setOut(api, source, popup);
    setView({ kind: 'waiting', source });
    void go(current.current);
  };
  return { api, view, problem, start, cancel: () => end(), pick };
}

export type CloudPicking = ReturnType<typeof useCloudPick>;
