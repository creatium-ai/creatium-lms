'use client';

import { Button, Dialog, Notice } from '@open-lms/maker-ui';
import type { JSX, ReactNode } from 'react';
import { Stack } from '../_assigned/styles';
import { DUE_COPY as C } from './due-copy';

export interface DateDialogProps {
  title: string;
  note?: string;
  saving: boolean;
  problem: string | null;
  onSave: () => void;
  onClose: () => void;
  children: ReactNode;
}

/** The dialog around one or two dates: cancel, save, and why saving did not work. */
export function DateDialog(props: DateDialogProps): JSX.Element {
  const { title, note, saving, problem, onSave, onClose, children } = props;
  return (
    <Dialog
      open
      title={title}
      description={note}
      busy={saving}
      onClose={onClose}
      actions={
        <>
          <Button variant="tertiary" disabled={saving} onClick={onClose}>
            {C.cancel}
          </Button>
          <Button loading={saving} busyLabel={C.saving} onClick={onSave}>
            {C.save}
          </Button>
        </>
      }
    >
      <Stack>
        {children}
        <div role="alert">{problem ? <Notice tone="warning">{problem}</Notice> : null}</div>
      </Stack>
    </Dialog>
  );
}
