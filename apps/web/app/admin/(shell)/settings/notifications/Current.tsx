import { Notice } from '@open-lms/maker-ui';
import type { ReactNode } from 'react';
import { RetryButton } from '../../../_ui/StateActions';
import type { useReview } from './useReview';

export type Outcome = { text: string; error?: boolean };

interface CurrentProps {
  said: Outcome | null;
  latest: ReturnType<typeof useReview>;
  children: ReactNode;
}
// An old list could hide that a message was sent, and it would be sent twice.
export function Current({ said, latest, children }: CurrentProps) {
  const failed = (
    <Notice tone="warning" action={<RetryButton onRetry={latest.reload} />}>
      Could not load notifications.
    </Notice>
  );
  return (
    <>
      {said && (
        <Notice role={said.error ? 'alert' : 'status'} tone={said.error ? 'warning' : 'info'}>
          {said.text}
        </Notice>
      )}
      {latest.refreshing && <p role="status">Loading notifications</p>}
      {!latest.refreshing && (latest.failed ? failed : children)}
    </>
  );
}
