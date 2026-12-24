'use client';

import type { DueDate } from '@open-lms/contracts';
import { Button, Dialog, Notice } from '@open-lms/maker-ui';
import { useRouter } from 'next/navigation';
import { useState, type JSX } from 'react';
import type { DueResult } from '../_actions/due';
import { Stack } from '../_assigned/styles';
import { dueFailed, DUE_COPY as C, dueTitle } from './due-copy';
import { DueField } from './DueField';
import { useDue } from './useDue';

export interface ChangeDueProps {
  /** Who the due date is for. */
  name: string;
  due: DueDate;
  note?: string;
  withDays?: boolean;
  send: (due: DueDate) => Promise<DueResult>;
  onSaved: () => void;
  onClose: () => void;
}

function useChangeDue({ due: current, send, onSaved }: ChangeDueProps) {
  const router = useRouter();
  const due = useDue(current);
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const save = async (): Promise<void> => {
    const next = due.read();
    if (next === null || saving) {
      return;
    }
    setSaving(true);
    setProblem(null);
    const result = await send(next).catch(() => ({ kind: 'unreachable' }) as const);
    setSaving(false);
    if (result.kind === 'done') {
      router.refresh();
      onSaved();
    } else {
      setProblem(dueFailed(result));
    }
  };
  return { due, saving, problem, save };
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
