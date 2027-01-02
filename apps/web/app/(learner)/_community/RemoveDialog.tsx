'use client';

import { ConfirmDialog } from '@open-lms/maker-ui';
import { useState, type JSX } from 'react';

/** A question before something is taken away. */
export function useAsking() {
  const [asked, setAsked] = useState(false);
  return { asked, ask: () => setAsked(true), close: () => setAsked(false) };
}

interface RemoveDialogProps {
  open: boolean;
  isReply: boolean;
  /** The person's own words. */
  mine?: boolean;
  busy: boolean;
  onConfirm: () => void;
  onClose: () => void;
}

export function RemoveDialog(props: RemoveDialogProps): JSX.Element {
  const { open, isReply, mine = false, busy, onConfirm, onClose } = props;
  const verb = mine ? 'Delete' : 'Remove';
  const message = isReply
    ? 'It goes away for everybody. You can’t undo this.'
    : 'It goes away for everybody, with all its replies. You can’t undo this.';
  return (
    <ConfirmDialog
      open={open}
      tone="danger"
      title={`${verb} this ${isReply ? 'reply' : 'post'}?`}
      message={message}
      confirmLabel={verb}
      loading={busy}
      onConfirm={onConfirm}
      onClose={onClose}
    />
  );
}
