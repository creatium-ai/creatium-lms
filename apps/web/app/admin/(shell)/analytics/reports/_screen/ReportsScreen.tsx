'use client';

import {
  SAVED_REPORT_LIMITS,
  type SavedReports,
  type SavedReportSummary,
} from '@open-lms/contracts';
import { Button, EmptyState, FileIcon, Lozenge, PlusIcon } from '@open-lms/maker-ui';
import { useRouter } from 'next/navigation';
import type { JSX } from 'react';
import type { ListProblem } from '../../../../_list/problem';
import { ProblemCard } from '../../../../_list/ProblemCard';
import { PageStack } from '../../../../_ui/parts';
import { STATUS_WORDS } from '../../../courses/_learners/learners-copy';
import * as Rows from '../../../settings/sign-in/_screen/styles';
import { ANALYTICS_PATH } from '../../_screen/address';
import * as C from '../_copy';
import { ReportTop } from './ReportTop';
import * as S from './styles';

type View = SavedReports | { problem: ListProblem };

const BACK = { href: ANALYTICS_PATH, label: C.ANALYTICS };

function ReportRow({ report }: { report: SavedReportSummary }): JSX.Element {
  return (
    <Rows.Row>
      <Rows.TokenText>
        <S.ReportLink href={C.reportPath(report.id)}>{report.name}</S.ReportLink>
        <Rows.Facts>
          <span>{STATUS_WORDS[report.status]}</span>
        </Rows.Facts>
      </Rows.TokenText>
      <Lozenge tone="neutral">{C.sharedText(report)}</Lozenge>
    </Rows.Row>
  );
}

function AddReport(): JSX.Element {
  const router = useRouter();
  return (
    <Button startIcon={<PlusIcon />} onClick={() => router.push(C.NEW_PATH)}>
      {C.ADD}
    </Button>
  );
}

/** Analytics > Saved reports: the person's own, and what others share. */
export function ReportsScreen({ view }: { view: View }): JSX.Element {
  if ('problem' in view) {
    return (
      <PageStack>
        <ReportTop title={C.REPORTS} back={BACK} />
        <ProblemCard rows={C.ROWS} clearHref={C.REPORTS_PATH} problem={view.problem} />
      </PageStack>
    );
  }
  const { items, canCreate } = view;
  const isFull = items.filter(({ mine }) => mine).length >= SAVED_REPORT_LIMITS.reports;
  const empty = canCreate ? C.EMPTY : C.EMPTY_READER;
  return (
    <PageStack>
      <ReportTop
        title={C.REPORTS}
        back={BACK}
        fact={C.LEAD}
        actions={canCreate && !isFull ? <AddReport /> : null}
      />
      <S.ListCard>
        {items.length > 0 ? (
          <Rows.ShortRows aria-label={C.REPORTS}>
            {items.map((report) => (
              <ReportRow key={report.id} report={report} />
            ))}
          </Rows.ShortRows>
        ) : (
          <EmptyState icon={<FileIcon />} {...empty} />
        )}
      </S.ListCard>
      {isFull ? <S.Soft>{C.FULL}</S.Soft> : null}
    </PageStack>
  );
}
