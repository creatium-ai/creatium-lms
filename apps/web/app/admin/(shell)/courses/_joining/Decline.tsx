'use client';

import { MAX_REQUEST_REASON } from '@open-lms/contracts';
import { Button, Dialog, TextField } from '@open-lms/maker-ui';
import { useState, type JSX } from 'react';
import { declineTitle, REQUESTS_COPY as C, type ListKind } from './copy';

interface DeclineProps {
  kind: ListKind;
  count: number;
  busy: boolean;
  onClose: () => void;
  onDecline: (reason: string) => void;
}

/** Asks once more, with room for a few words to the people it is about. */
export function Decline({ kind, count, busy, onClose, onDecline }: DeclineProps): JSX.Element {
  const [reason, setReason] = useState('');
  return (
    <Dialog
      open
      title={declineTitle(kind, count)}
      busy={busy}
      onClose={onClose}
      actions={
        <>
          <Button variant="secondary" disabled={busy} onClick={onClose}>
            {C.cancel}
          </Button>
          <Button loading={busy} onClick={() => onDecline(reason.trim())}>
            {kind === 'requests' ? C.decline : C.remove}
          </Button>
        </>
      }
    >
      <TextField
        label={C.reason}
        hint={C.reasonHint}
        placeholder={C.reasonExample}
        maxLength={MAX_REQUEST_REASON}
        value={reason}
        disabled={busy}
        onChange={(event) => setReason(event.target.value)}
      />
    </Dialog>
  );
}
