import type { ReportRow, SavedReport } from '@open-lms/contracts';
import { EmptyState, FileIcon, Notice, RowList, Table } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { useListNavigation, usePreviousPage } from '../../../../_list/navigation';
import { Pager } from '../../../../_list/Pager';
import { usePaging, type Paging } from '../../../../_list/paging';
import { ProblemCard } from '../../../../_list/ProblemCard';
import { ListStack, NarrowOnly, Results, WideOnly } from '../../../../_list/styles';
import { VisuallyHidden } from '../../../../_ui/parts';
import { linesText, REPORT } from '../_copy';
import { rowsHref, type ReportState } from '../_state/address';
import type { RowsView } from '../_state/rows';
import { columnsOf, rowOf } from './cells';
import * as S from './styles';

/** Room for each column, so that a wide report scrolls sideways instead of squeezing. */
const COLUMN_WIDTH = 140;

interface ShownProps {
  report: SavedReport;
  view: Extract<RowsView, { kind: 'rows' }>;
  pending: boolean;
  paging: Paging<ReportState>;
}

type LinesProps = Pick<ShownProps, 'report' | 'pending'> & { rows: readonly ReportRow[] };

/** The lines of a report: a table where there is room, a list with every column on a phone. */
const Lines = ({ report: { name, fields }, rows, pending }: LinesProps): JSX.Element => (
  <>
    <WideOnly>
      <Table
        caption={name}
        columns={columnsOf(fields)}
        rows={rows}
        getRowId={({ enrolmentId }) => enrolmentId}
        busy={pending}
        minWidth={fields.length * COLUMN_WIDTH}
      />
    </WideOnly>
    <NarrowOnly aria-busy={pending || undefined}>
      <RowList
        aria-label={name}
        items={rows.map((row) => {
          const { title, lines } = rowOf(fields, row);
          const caption = lines.map((line) => <S.Line key={line}>{line}</S.Line>);
          return { key: row.enrolmentId, title, caption };
        })}
      />
    </NarrowOnly>
  </>
);

function Shown({ report, view, pending, paging }: ShownProps): JSX.Element {
  const { state, next, rows } = view;
  const first = rowsHref(report.id, { after: null });
  const place = { key: 'lms_saved_report', filters: first, after: state.after, next };
  const previous = usePreviousPage(place);
  if (rows.length === 0 && state.after === null) {
    return (
      <S.ListCard>
        <EmptyState icon={<FileIcon />} title={REPORT.emptyTitle} body={REPORT.emptyBody} />
      </S.ListCard>
    );
  }
  return (
    <>
      <Lines report={report} rows={rows} pending={pending} />
      <Pager
        label={REPORT.pager}
        countText={linesText(rows.length)}
        onFirstPage={state.after === null}
        previous={previous}
        next={next}
        pending={pending}
        paging={paging.paging}
        onPage={paging.page}
        touch
      />
    </>
  );
}

/** A page of a report: one line for each person and course. */
export function ReportTable(props: { report: SavedReport; view: RowsView }): JSX.Element {
  const { report, view } = props;
  const { pending, go } = useListNavigation(view.state, (state) => rowsHref(report.id, state));
  const paging = usePaging(view, go, pending);
  if (view.kind === 'problem') {
    const clearHref = rowsHref(report.id, { after: null });
    return <ProblemCard rows={REPORT.rows} clearHref={clearHref} problem={view.problem} />;
  }
  return (
    <Results
      ref={paging.results}
      tabIndex={-1}
      role="region"
      aria-label={report.name}
      aria-busy={pending || undefined}
    >
      <ListStack>
        {view.recovered ? <Notice role="status">{REPORT.recovered}</Notice> : null}
        <Shown report={report} view={view} pending={pending} paging={paging} />
      </ListStack>
      <VisuallyHidden role="status">{pending ? REPORT.loading : ''}</VisuallyHidden>
    </Results>
  );
}
