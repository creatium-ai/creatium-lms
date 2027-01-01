import { ReportEvery, type SavedReport } from '@open-lms/contracts';
import { Button, Select } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { useChanges, type Changes } from '../../../settings/sign-in/_screen/useChanges';
import { emailReportAction, type EmailResult } from '../_actions';
import { EMAIL } from '../_copy';
import { reportReason } from '../_reasons';
import * as S from './styles';

const NEVER = 'never';
const OPTIONS = [
  { value: NEVER, label: EMAIL.never },
  ...ReportEvery.options.map((value) => ({ value, label: EMAIL[value] })),
];

/** How often the person gets a report by email. Each choice is saved at once. */
export function useEmailChoice({ id }: SavedReport) {
  const changes = useChanges();
  const choose = async (value: string): Promise<void> => {
    const every = value === NEVER ? null : ReportEvery.parse(value);
    const answer = await changes.run(() => emailReportAction(id, every));
    const result = answer as EmailResult | null;
    if (result?.kind === 'saved') {
      changes.say({ tone: 'done', text: every === null ? EMAIL.stopped : EMAIL.saved });
    } else if (result) {
      changes.say({ tone: 'problem', text: reportReason(result.reason, result.requestId) });
    }
  };
  return { changes, choose: (value: string) => void choose(value) };
}

interface EmailChoiceProps {
  report: SavedReport;
  changes: Changes;
  choose: (value: string) => void;
}

/** Not shown to who can get none, such as an auditor. */
export function EmailChoice({ report, changes, choose }: EmailChoiceProps): JSX.Element | null {
  if (report.emailEvery === undefined) {
    return null;
  }
  return (
    <S.Narrow>
      <Select
        label={EMAIL.label}
        placeholder={EMAIL.never}
        options={OPTIONS}
        value={report.emailEvery ?? NEVER}
        disabled={changes.pending}
        onChange={choose}
      />
      {report.emailsFewer && report.emailEvery ? (
        <S.Fewer>
          <S.Soft>{EMAIL.fewer}</S.Soft>
          <Button
            variant="secondary"
            size="sm"
            disabled={changes.pending}
            onClick={() => choose(report.emailEvery ?? NEVER)}
          >
            {EMAIL.widen}
          </Button>
        </S.Fewer>
      ) : null}
    </S.Narrow>
  );
}
