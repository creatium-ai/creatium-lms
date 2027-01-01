'use client';

import type { MessageReport } from '@open-lms/contracts';
import { Button, ConfirmDialog, SectionCard } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { LocalDate } from '../../../../(learner)/_courses/LocalDate';
import { closeReport } from './actions';
import { Failed } from './Failed';
import * as S from './styles';
import { useAsked } from './useAsked';

const NO_NAME = 'Someone';
const nameOf = ({ name }: { name: string | null }): string => name ?? NO_NAME;

function Lines({ report }: { report: MessageReport }): JSX.Element {
  const { lines, reporter, about } = report;
  return (
    <S.Lines>
      {lines.map(({ byReporter, text, at }, index) => (
        <S.Line key={index} data-reported={index === lines.length - 1}>
          <strong>{nameOf(byReporter ? reporter : about)}</strong>{' '}
          <LocalDate iso={at} short dayFirst />
          <S.Text>{text}</S.Text>
        </S.Line>
      ))}
    </S.Lines>
  );
}

function Report({ report }: { report: MessageReport }): JSX.Element {
  const { asked, ask, busy, error, confirm } = useAsked(() => closeReport(report.id));
  const { about, reporter, at } = report;
  return (
    <S.Report>
      <Failed error={error} />
      <S.Head>
        <div>
          <S.PersonLink href={`/admin/people/${about.id}`}>{nameOf(about)}</S.PersonLink>
          <S.Soft>
            Reported by {nameOf(reporter)}, <LocalDate iso={at} dayFirst />
          </S.Soft>
        </div>
        <Button size="sm" variant="secondary" onClick={() => ask(true)}>
          Close report
        </Button>
      </S.Head>
      <Lines report={report} />
      <ConfirmDialog
        open={asked}
        loading={busy}
        title="Close this report?"
        message="This copy of the messages is deleted. Nobody is told."
        confirmLabel="Close report"
        onClose={() => ask(false)}
        onConfirm={confirm}
      />
    </S.Report>
  );
}

interface ReportsProps {
  reports: readonly MessageReport[];
  enabled: boolean;
}

/** The oldest first. Nothing is shown while messages are off and nobody waits. */
export function Reports({ reports, enabled }: ReportsProps): JSX.Element | null {
  if (reports.length === 0 && !enabled) {
    return null;
  }
  return (
    <SectionCard
      title="Reported messages"
      description="The reported message comes last, after up to five before it."
    >
      {reports.length === 0 ? (
        <S.Soft>Nothing reported</S.Soft>
      ) : (
        <S.List>
          {reports.map((report) => (
            <Report key={report.id} report={report} />
          ))}
        </S.List>
      )}
    </SectionCard>
  );
}
