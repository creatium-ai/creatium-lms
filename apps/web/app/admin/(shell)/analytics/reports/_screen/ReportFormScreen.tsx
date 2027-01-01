'use client';

import type { SavedReport } from '@open-lms/contracts';
import { useRouter } from 'next/navigation';
import type { JSX } from 'react';
import { PageStack } from '../../../../_ui/parts';
import { ChangeNotice } from '../../../settings/sign-in/_screen/ChangeNotice';
import * as C from '../_copy';
import { ReportForm } from './ReportForm';
import { ReportTop } from './ReportTop';
import { useReportForm } from './useReportForm';

interface ReportFormScreenProps {
  /** Null: a new one. */
  report: SavedReport | null;
  /** Whether this person may see groups, and not only teams. */
  groups: boolean;
}

/** The page where a report is made or changed. */
export function ReportFormScreen({ report, groups }: ReportFormScreenProps): JSX.Element {
  const router = useRouter();
  const form = useReportForm(report);
  const backTo = report ? C.reportPath(report.id) : C.REPORTS_PATH;
  return (
    <PageStack>
      <ReportTop title={report?.name ?? C.ADD} />
      <ChangeNotice changes={form.changes} shown={report} />
      <ReportForm form={form} groups={groups} onCancel={() => router.push(backTo)} />
    </PageStack>
  );
}
