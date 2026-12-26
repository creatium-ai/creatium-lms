'use client';

import { ConfirmDialog } from '@open-lms/maker-ui';
import { useState } from 'react';
import { PACKAGE_COPY as P } from '../_package/package-copy';
import { useCloseWarning, useHeldBack, useScreenOn } from './browser';

export interface ClosingOptions {
  isSending: boolean;
  /** What closing would stop, as a question. */
  words: { title: string; message: string };
  cancel: () => void;
  onClose: () => void;
}

/** Closing a dialog while its file is on the way: asked first, as that ends the sending. */
export function useClosing({ isSending, words, cancel, onClose }: ClosingOptions) {
  const [isAsking, setAsking] = useState(false);
  useScreenOn(isSending);
  useCloseWarning(isSending);
  useHeldBack(isSending, () => setAsking(true));
  const question = (
    <ConfirmDialog
      open={isAsking && isSending}
      {...words}
      confirmLabel={P.close}
      cancelLabel={P.stay}
      onClose={() => setAsking(false)}
      onConfirm={() => {
        cancel();
        onClose();
      }}
    />
  );
  return { question, close: () => (isSending ? setAsking(true) : onClose()) };
}
