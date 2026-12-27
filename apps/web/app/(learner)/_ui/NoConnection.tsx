'use client';

import { ConfirmDialog } from '@open-lms/maker-ui';
import { useState, type JSX } from 'react';
import { useHeldLink } from './held-link';

export const NO_CONNECTION = {
  title: 'There is no connection',
  body: 'The page could not open. Check your connection, then try again.',
  still: 'There is still no connection. Check it, then try again.',
  retry: 'Try again',
  stay: 'Stay here',
} as const;

/** Keeps the learner on the page when a link is pressed offline, and says why it did not open. */
export function NoConnection(): JSX.Element {
  const { isHeld, tryAgain, letGo } = useHeldLink();
  const [isTrying, setTrying] = useState(false);
  const [hasTried, setTried] = useState(false);
  const close = () => {
    setTried(false);
    letGo();
  };
  const retry = async () => {
    setTrying(true);
    setTried(!(await tryAgain()));
    setTrying(false);
  };
  return (
    <ConfirmDialog
      open={isHeld}
      title={NO_CONNECTION.title}
      message={
        <span aria-live="polite">{hasTried ? NO_CONNECTION.still : NO_CONNECTION.body}</span>
      }
      confirmLabel={NO_CONNECTION.retry}
      cancelLabel={NO_CONNECTION.stay}
      loading={isTrying}
      onConfirm={() => void retry()}
      onClose={close}
    />
  );
}
