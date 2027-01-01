import { Notice } from '@open-lms/maker-ui';
import type { JSX } from 'react';

export type FinishOutcome = 'idle' | 'failed' | 'unknown';
export type FinishStatus = FinishOutcome | 'pending';

/** A missing answer is not proof that the server refused the completion. */
export function FinishNotice({ status }: { status: FinishStatus }): JSX.Element | null {
  if (status === 'unknown') {
    return <Notice tone="warning">We could not confirm completion. Try again.</Notice>;
  }
  return status === 'failed' ? <Notice tone="warning">That did not save. Try again.</Notice> : null;
}
