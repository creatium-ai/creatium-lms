'use client';

import type { DueDate } from '@open-lms/contracts';
import { Button, Dialog, Notice } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import type { DueResult } from '../_actions/due';
import { Stack } from '../_assigned/styles';
import { DUE_COPY as C, dueTitle } from './due-copy';
import { DueField } from './DueField';
import { useChangeDue } from './useChangeDue';

export interface ChangeDueProps {
  /** Who the due date is for. */
  name: string;
  due: DueDate;
  note?: string;
  withDays?: boolean;
  /** `was`: the due date that whoever sends it saw. */
  send: (due: DueDate, was: DueDate) => Promise<DueResult>;
  onSaved: () => void;
  onClose: () => void;
}

/** Another due date, or none, for a group, a team or one person. */
export function ChangeDue(props: ChangeDueProps): JSX.Element {
  const { name, note, withDays, onClose } = props;
  const { due, saving, problem, save } = useChangeDue(props);
  return (
    <Dialog
      open
      title={dueTitle(name)}
      description={note}
      busy={saving}
      onClose={onClose}
      actions={
        <>
          <Button variant="tertiary" disabled={saving} onClick={onClose}>
            {C.cancel}
          </Button>
          <Button loading={saving} busyLabel={C.saving} onClick={() => void save()}>
            {C.save}
          </Button>
        </>
      }
    >
      <Stack>
        <DueField due={due} disabled={saving} withDays={withDays} />
        <div role="alert">{problem ? <Notice tone="warning">{problem}</Notice> : null}</div>
      </Stack>
    </Dialog>
  );
}
