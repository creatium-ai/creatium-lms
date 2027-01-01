'use client';

import { Button, Dialog } from '@open-lms/maker-ui';
import { useEffect, useLayoutEffect, useState, type JSX } from 'react';
import { useTexts } from '../_language/LanguageProvider';
import { MESSAGE_WORDS, STATE_WORDS } from '../admin/_ui/words';
import { bindPageTo } from './page-lms';

const KEY = 'lms_open';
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
  const { title, body } = useTexts(STATE_WORDS).company_changed;
  const { reload } = useTexts(MESSAGE_WORDS);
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
      title={title}
      description={body}
      onClose={() => setLeft(false)}
      actions={<Button onClick={() => window.location.reload()}>{reload}</Button>}
    />
  );
}
