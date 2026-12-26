'use client';

import { ConfirmDialog } from '@open-lms/maker-ui';
import { useState } from 'react';
import { PACKAGE_COPY as P } from '../_package/package-copy';
import { useCloseWarning, useHeldBack, useScreenOn } from './browser';

export interface ClosingOptions {
  isSending: boolean;
  /** Whether the browser asks too, before the tab itself is closed. */
  isLost?: boolean;
  /** What closing would stop, as a question. */
  words: { title: string; message: string; confirmLabel?: string };
  /** Ends the sending. Left out where going away does that. */
  cancel?: () => void;
  onClose: () => void;
}

/** Closing a dialog while its file is on the way: asked first, as that ends the sending. */
export function useClosing(options: ClosingOptions) {
  const { isSending, isLost = isSending, words, cancel, onClose } = options;
  const [isAsking, setAsking] = useState(false);
  if (isAsking && !isSending) {
    // It ended by itself, so the next upload is not asked about before anyone closes.
    setAsking(false);
  }
  useScreenOn(isSending);
  useCloseWarning(isLost);
  useHeldBack(isSending, () => setAsking(true));
  const question = (
    <ConfirmDialog
      open={isAsking && isSending}
      confirmLabel={P.close}
      {...words}
      cancelLabel={P.stay}
      onClose={() => setAsking(false)}
      onConfirm={() => {
        cancel?.();
        onClose();
      }}
    />
  );
  return { question, close: () => (isSending ? setAsking(true) : onClose()) };
}
