'use client';

import { Button } from '@open-lms/maker-ui';
import { useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { reloadPage } from '../_lms/leave';
import { UPDATE_COPY as C } from './copy';

function subscribe(changed: () => void): () => void {
  document.addEventListener('focusin', changed);
  return () => document.removeEventListener('focusin', changed);
}

function activeDialog(): Element | null {
  const dialog = document.activeElement?.closest('[aria-modal="true"]');
  return dialog?.querySelector('[data-overlay="head"]') ?? dialog ?? null;
}

/** Follow focus back to the open dialog, where Tab cannot reach the page bar. */
export function DialogReload() {
  const target = useSyncExternalStore(subscribe, activeDialog, () => null);
  return (
    target &&
    createPortal(
      <Button size="sm" variant="secondary" onClick={reloadPage}>
        {C.reload}
      </Button>,
      target,
    )
  );
}
