'use client';

import type { DueDate } from '@open-lms/contracts';
import { useRouter } from 'next/navigation';
import { useState, type JSX } from 'react';
import type { DueResult } from '../_actions/due';
import { DateDialog } from './DateDialog';
import { dueFailed, dueTitle } from './due-copy';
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

/** Another due date, or none, for a group or a team. */
export function ChangeDue(props: ChangeDueProps): JSX.Element {
  const { name, note, withDays, onClose } = props;
  const { due, saving, problem, save } = useChangeDue(props);
  return (
    <DateDialog
      title={dueTitle(name)}
      note={note}
      saving={saving}
      problem={problem}
      onSave={() => void save()}
      onClose={onClose}
    >
      <DueField due={due} disabled={saving} withDays={withDays} />
    </DateDialog>
  );
}
