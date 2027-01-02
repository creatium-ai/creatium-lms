'use client';

import type { LtiSharedCourse } from '@open-lms/contracts';
import { ConfirmDialog } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import type { Changes } from '../../sign-in/_screen/useChanges';
import { endSharingAction } from './actions';
import type { EndResult } from './changes';
import * as C from './copy';

export interface SharedDialogProps {
  open: boolean;
  shared: LtiSharedCourse;
  changes: Changes;
  onClose: () => void;
}

/** Ends the way in from the other LMS, after saying what stops with it. */
export function RemoveShared({ open, shared, changes, onClose }: SharedDialogProps): JSX.Element {
  const confirm = async (): Promise<void> => {
    const result = await changes.run<EndResult>(() => endSharingAction(shared.id));
    onClose();
    if (result?.kind === 'removed') {
      changes.say({ tone: 'done', text: C.SAID.removed });
    } else if (result?.kind === 'refused') {
      const text = C.reasonText(result.reason, result.requestId);
      changes.say({ tone: 'problem', text, unsure: result.reason === 'unreachable' });
    }
  };
  return (
    <ConfirmDialog
      open={open}
      tone="danger"
      title={C.removeTitle(shared.name)}
      message={C.REMOVE_TEXT}
      confirmLabel={C.REMOVE_CONFIRM}
      loading={changes.pending}
      onClose={onClose}
      onConfirm={() => void confirm()}
    />
  );
}
