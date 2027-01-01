'use client';

import type { CourseEntry } from '@open-lms/contracts';
import { ConfirmDialog, Notice } from '@open-lms/maker-ui';
import { useState, type JSX } from 'react';
import { unlessOld } from '../../../../_update/old-page';
import { removeEntryAction, type EntryOutcome, type Lost } from './actions';
import { ENTRIES_COPY as C, troubleOf } from './copy';

interface RemoveDialogProps {
  courseId: string;
  entry: CourseEntry;
  onRemoved: () => void;
  onClose: () => void;
}

export function RemoveDialog(props: RemoveDialogProps): JSX.Element {
  const { courseId, entry, onRemoved, onClose } = props;
  const [isRemoving, setRemoving] = useState(false);
  const [wrong, setWrong] = useState<string | null>(null);
  const confirm = async (): Promise<void> => {
    setRemoving(true);
    setWrong(null);
    const removing = removeEntryAction({ courseId, entryId: entry.id });
    const outcome = await unlessOld<EntryOutcome | Lost>(removing, { kind: 'lost' });
    setRemoving(false);
    // Someone else removed it first, which is what was asked for.
    if (outcome?.kind === 'saved' || outcome?.kind === 'gone') {
      onRemoved();
    } else if (outcome) {
      setWrong(troubleOf(outcome.kind));
    }
  };
  return (
    <ConfirmDialog
      open
      tone="danger"
      phone="sheet"
      title={C.removeTitle}
      message={C.removeBody}
      confirmLabel={C.remove}
      loading={isRemoving}
      onConfirm={() => void confirm()}
      onClose={onClose}
    >
      {wrong === null ? null : (
        <div role="alert">
          <Notice tone="warning">{wrong}</Notice>
        </div>
      )}
    </ConfirmDialog>
  );
}
