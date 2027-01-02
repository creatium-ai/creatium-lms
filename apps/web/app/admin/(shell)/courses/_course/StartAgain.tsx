'use client';

import { ConfirmDialog, Switch } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { START_AGAIN as C } from '../_copy/copy';
import type { StartingAgain } from './useStartAgain';

/** Says what happens to the course and its people, before there is a copy for the new ones. */
export function StartAgain({ again }: { again: StartingAgain }): JSX.Element {
  const { question, setEndJoining, close, confirm } = again;
  return (
    <ConfirmDialog
      open={question.open}
      onClose={close}
      onConfirm={confirm}
      title={C.title}
      message={C.body}
      confirmLabel={C.confirm}
      phone="sheet"
    >
      {question.canEndJoining ? (
        <Switch
          label={C.endJoining}
          description={C.endJoiningAbout}
          checked={question.endJoining}
          onChange={setEndJoining}
        />
      ) : null}
    </ConfirmDialog>
  );
}
