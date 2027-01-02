import type { SavedReport } from '@open-lms/contracts';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useChanges } from '../../../settings/sign-in/_screen/useChanges';
import { deleteReportAction, type DeleteResult } from '../_actions';
import { REPORTS_PATH } from '../_copy';
import { reportReason } from '../_reasons';

/** Deletes a report after one question, and goes back to the list. */
export function useDeleting({ id, revision }: SavedReport) {
  const router = useRouter();
  const changes = useChanges();
  const [asking, setAsking] = useState(false);
  const confirm = async (): Promise<void> => {
    setAsking(false);
    const answer = await changes.run(() => deleteReportAction(id, revision));
    const result = answer as DeleteResult | null;
    if (result?.kind === 'deleted') {
      router.replace(REPORTS_PATH);
    } else if (result) {
      changes.say({ tone: 'problem', text: reportReason(result.reason, result.requestId) });
    }
  };
  return {
    changes,
    asking,
    ask: () => setAsking(true),
    close: () => setAsking(false),
    confirm: () => void confirm(),
  };
}
