'use client';

import { ConfirmDialog } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import type { Changes } from '../../sign-in/_screen/useChanges';
import { reasonText } from '../_copy/reasons';
import type { OutsideTool } from '../_state/tool';
import { pauseAddonAction } from './actions';
import type { PauseResult } from './pause';
import { PAUSE, pauseTitle, RESUME, resumeTitle } from './stop-copy';

export interface PauseDialogProps {
  open: boolean;
  tool: OutsideTool;
  /** To stop it. Otherwise it is turned back on. */
  isPause: boolean;
  changes: Changes;
  onClose: () => void;
}

/** Stops an add-on or turns it back on, after saying what stops and what stays. */
export function PauseDialog({ tool, isPause, changes, ...rest }: PauseDialogProps): JSX.Element {
  const copy = isPause ? PAUSE : RESUME;
  const confirm = async (): Promise<void> => {
    const result = await changes.run<PauseResult>(() => pauseAddonAction(tool.id, isPause));
    rest.onClose();
    if (result?.kind === 'paused') {
      changes.say({ tone: 'done', text: copy.done });
    } else if (result?.kind === 'refused') {
      changes.say({
        tone: 'problem',
        text: reasonText(result.reason, result.requestId),
        unsure: result.reason === 'unreachable',
      });
    }
  };
  return (
    <ConfirmDialog
      {...rest}
      title={isPause ? pauseTitle(tool.name) : resumeTitle(tool.name)}
      message={copy.text}
      confirmLabel={copy.confirm}
      loading={changes.pending}
      onConfirm={() => void confirm()}
    />
  );
}
