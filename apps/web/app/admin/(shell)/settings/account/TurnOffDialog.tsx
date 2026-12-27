'use client';

import { Button, Dialog, Notice } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { turnOffTwoStepAction } from './actions';
import { AgainDialog } from './AgainDialog';
import { COPY as C, TURN_OFF_PROBLEMS } from './copy';
import type { ChangeDialogProps } from './PasswordDialog';
import { useChange } from './use-change';

/** Asks once, and says what is left to protect the account. */
export function TurnOffDialog(props: ChangeDialogProps): JSX.Element {
  const { fresh, againHref, returnFocus, onClose, onSaved } = props;
  const { busy, problem, send } = useChange(fresh, onSaved);
  if (problem === 'sign_in_again') {
    return <AgainDialog href={againHref} onClose={onClose} />;
  }
  return (
    <Dialog
      open
      onClose={onClose}
      returnFocus={returnFocus}
      busy={busy}
      size="sm"
      phone="sheet"
      role="alertdialog"
      title={C.offTitle}
      description={C.offBody}
      actions={
        <>
          <Button variant="secondary" disabled={busy} onClick={onClose}>
            {C.cancel}
          </Button>
          <Button
            loading={busy}
            busyLabel={C.turningOff}
            onClick={() => void send(turnOffTwoStepAction)}
          >
            {C.turnOff}
          </Button>
        </>
      }
    >
      {problem ? (
        <Notice tone="warning" role="alert">
          {TURN_OFF_PROBLEMS[problem]}
        </Notice>
      ) : null}
    </Dialog>
  );
}
