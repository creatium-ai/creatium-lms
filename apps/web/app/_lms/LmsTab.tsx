'use client';

import { Button, Dialog } from '@open-lms/maker-ui';
import { useEffect, useLayoutEffect, useState, type JSX } from 'react';
import { COMPANY_STATES } from '../admin/_ui/state-copy';
import { bindPageTo } from './page-lms';

const KEY = 'lms_open';
const COPY = COMPANY_STATES.company_changed;
// The server draws no effects, and React warns about this one there.
const useBeforeOthers = typeof window === 'undefined' ? useEffect : useLayoutEffect;

/** Tells the other tabs which LMS is open now. A browser that keeps nothing still has the API. */
function tellOthers(id: string): void {
  try {
    window.localStorage.setItem(KEY, id);
  } catch {
    // Nothing is lost: the API refuses what an older tab asks.
  }
}

/**
 * Ties a page to the LMS it was made for. Stands before the page itself, so that its effect runs
 * before anything there asks the server.
 */
export function LmsTab({ id }: { id: string }): JSX.Element | null {
  const [left, setLeft] = useState(false);
  useBeforeOthers(() => bindPageTo(id), [id]);
  useEffect(() => {
    tellOthers(id);
    const heard = ({ key, newValue }: StorageEvent): void => {
      if (key === KEY && newValue !== null) {
        setLeft(newValue !== id);
      }
    };
    window.addEventListener('storage', heard);
    return () => window.removeEventListener('storage', heard);
  }, [id]);
  if (!left) {
    return null;
  }
  return (
    <Dialog
      open
      size="sm"
      title={COPY.title}
      description={COPY.body}
      onClose={() => setLeft(false)}
      actions={<Button onClick={() => window.location.reload()}>{COPY.reload}</Button>}
    />
  );
}
