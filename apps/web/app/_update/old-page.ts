'use client';

import { unstable_isUnrecognizedActionError } from 'next/navigation';
import { useSyncExternalStore } from 'react';

/**
 * Whether this page is from before an update of the LMS, whatever part of the page finds it out.
 * It never becomes new again: only loading it anew helps.
 */
export interface OldPageState {
  isOld: boolean;
  /** The notice is open over the page. */
  isAsked: boolean;
  /** It was closed once, so the bar stays. */
  isTold: boolean;
}

const NEW: OldPageState = { isOld: false, isAsked: false, isTold: false };
let state = NEW;
const listeners = new Set<() => void>();

function set(next: OldPageState): void {
  state = next;
  listeners.forEach((listener) => listener());
}

export const isPageOld = (): boolean => state.isOld;

/** Skip automatic reads that would discard a draft. Access checks and retries still use the router. */
export function refreshAfterChange(router: { refresh: () => void }): void {
  if (!isPageOld()) {
    router.refresh();
  }
}

/** The server does not have something of this page any more. Opens the notice, also once more. */
export function markOld(): void {
  if (!state.isAsked) {
    set({ ...state, isOld: true, isAsked: true });
  }
}

/**
 * What came of a step: `lost` when no answer came, and null when the server refused it as one of an
 * old page. Nothing was done then, so what was filled in has to stay in sight: the notice says so.
 */
export const unlessOld = <T>(sent: Promise<T>, lost: T): Promise<T | null> =>
  sent.catch((error: unknown) => (unstable_isUnrecognizedActionError(error) ? null : lost));

let closings = 0;

/** What failed before the notice was closed was told by it, however late that turns out. */
export const timesClosed = (): number => closings;

export function closeNotice(): void {
  closings += 1;
  set({ ...state, isAsked: false, isTold: true });
}

/** For tests: they share what a page keeps until it is loaded anew. */
export const forgetOldPage = (): void => set(NEW);

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export const useOldPage = (): OldPageState =>
  useSyncExternalStore(
    subscribe,
    () => state,
    () => NEW,
  );
