'use client';

import type { DueDate } from '@open-lms/contracts';
import type { JSX } from 'react';
import type { DueResult } from '../_actions/due';
import { DateDialog } from './DateDialog';
import { dueTitle } from './due-copy';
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
