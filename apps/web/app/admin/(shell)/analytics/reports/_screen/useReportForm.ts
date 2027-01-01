import type { SavedReport } from '@open-lms/contracts';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { newId } from '../../../../../_ui/new-id';
import { useChanges } from '../../../settings/sign-in/_screen/useChanges';
import { saveReportAction, type SaveResult } from '../_actions';
import { reportPath } from '../_copy';
import { reportReason } from '../_reasons';
import { draftOf, errorsOf, givenOf, type DraftErrors, type ReportDraft } from '../_state/draft';

/** The form of one report: `report` is null for a new one. A saved one is opened. */
export function useReportForm(report: SavedReport | null) {
  const router = useRouter();
  const changes = useChanges();
  const [draft, setDraft] = useState(() => draftOf(report));
  const [errors, setErrors] = useState<DraftErrors>({});
  // What the form was filled from: a save over a change unseen has to be refused.
  const [base] = useState(report);
  // The same for each try, so that a lost answer never makes two.
  const [key] = useState(newId);
  const set = (change: Partial<ReportDraft>): void => {
    setErrors({});
    setDraft((before) => ({ ...before, ...change }));
  };
  const save = async (): Promise<void> => {
    const wrong = errorsOf(draft);
    setErrors(wrong);
    if (Object.keys(wrong).length > 0) {
      return;
    }
    const given = givenOf(draft);
    const body = base ? { ...given, revision: base.revision } : { ...given, key };
    const answer = await changes.run(() => saveReportAction(base?.id ?? null, body));
    const result = answer as SaveResult | null;
    if (result?.kind === 'saved') {
      router.replace(reportPath(result.report.id));
    } else if (result) {
      changes.say({ tone: 'problem', text: reportReason(result.reason, result.requestId) });
    }
  };
  return { draft, errors, set, changes, save: () => void save() };
}

export type ReportFormState = ReturnType<typeof useReportForm>;
