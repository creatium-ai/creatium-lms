'use client';

import type { SavedReport } from '@open-lms/contracts';
import { Button, ConfirmDialog, Notice } from '@open-lms/maker-ui';
import { useRouter } from 'next/navigation';
import type { JSX } from 'react';
import { PageStack } from '../../../../_ui/parts';
import { useFileExport, type FileExport } from '../../../../_ui/useFileExport';
import { fileNameOf } from '../../../courses/_learners/learner-filter';
import { ChangeNotice } from '../../../settings/sign-in/_screen/ChangeNotice';
import * as C from '../_copy';
import type { RowsView } from '../_state/rows';
import { EmailChoice, useEmailChoice } from './EmailChoice';
import { ReportTable } from './ReportTable';
import { ReportTop } from './ReportTop';
import * as S from './styles';
import { useDeleting } from './useDeleting';

interface ActionsProps {
  report: SavedReport;
  file: FileExport;
  deleting: ReturnType<typeof useDeleting>;
}

function Actions({ report, file, deleting }: ActionsProps): JSX.Element {
  const router = useRouter();
  const { pending } = deleting.changes;
  return (
    <S.Buttons>
      {report.canDelete ? (
        <Button variant="tertiary" loading={pending} onClick={deleting.ask}>
          {C.REMOVE.button}
        </Button>
      ) : null}
      {report.mine ? (
        <Button variant="secondary" onClick={() => router.push(C.editPath(report.id))}>
          {C.REPORT.edit}
        </Button>
      ) : null}
      <Button loading={file.busy} onClick={file.run}>
        {C.REPORT.csv}
      </Button>
      <ConfirmDialog
        open={deleting.asking}
        tone="danger"
        title={C.REMOVE.title}
        message={report.shared ? C.REMOVE.shared : C.REMOVE.mine}
        confirmLabel={C.REMOVE.button}
        onClose={deleting.close}
        onConfirm={deleting.confirm}
      />
    </S.Buttons>
  );
}

/** One report as it stands now, for whoever looks at it. */
export function ReportScreen({
  report,
  rows,
}: {
  report: SavedReport;
  rows: RowsView;
}): JSX.Element {
  const file = useFileExport(C.filePath(report.id), fileNameOf(report.name));
  const deleting = useDeleting(report);
  const email = useEmailChoice(report);
  return (
    <PageStack>
      <ReportTop
        title={report.name}
        fact={C.aboutText(report)}
        actions={<Actions report={report} file={file} deleting={deleting} />}
      />
      <ChangeNotice changes={deleting.changes} shown={report} />
      <ChangeNotice changes={email.changes} shown={report} />
      {C.isMissing(report) ? (
        <Notice tone="warning" role="status">
          {C.REPORT.missing}
        </Notice>
      ) : null}
      {file.problem ? (
        <Notice tone="warning" role="alert">
          {C.FILE_PROBLEMS[file.problem]}
        </Notice>
      ) : null}
      <EmailChoice report={report} changes={email.changes} choose={email.choose} />
      <ReportTable report={report} view={rows} />
    </PageStack>
  );
}
