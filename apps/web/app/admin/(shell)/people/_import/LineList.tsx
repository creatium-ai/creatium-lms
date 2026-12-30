'use client';

import type { ImportRow } from '@open-lms/contracts';
import type { JSX } from 'react';
import { VisuallyHidden } from '../../../_ui/parts';
import * as C from '../_copy/import';
import { BECOMES, heldText, NOTHING, WHAT } from '../_copy/import-change';
import { LEARNER } from '../_copy/roles';
import { MoreLines, type MoreLinesProps } from './MoreLines';
import * as S from './styles';

export interface LineListProps extends Omit<MoreLinesProps<ImportRow>, 'keyOf' | 'lineOf'> {
  /** The own fields that the changes of a line name by their place. */
  ownColumns?: readonly string[];
}

interface LineProps extends Pick<LineListProps, 'ownColumns'> {
  row: ImportRow;
}

// Someone added without a role is a learner. For any other line it is only what the file says.
const restOf = ({ team, role, outcome }: ImportRow): string =>
  [role || (outcome === 'new' ? LEARNER : ''), team].filter(Boolean).join(' · ');

const OneChange = (props: { of: string; from: string; to: string }): JSX.Element => (
  <span>
    {props.of}: {props.from} <span aria-hidden="true">→</span>{' '}
    <VisuallyHidden>{BECOMES} </VisuallyHidden>
    <b>{props.to}</b>
  </span>
);

/** Every change of a line, each on its own. */
const Changes = ({ row, ownColumns = [] }: LineProps): JSX.Element => (
  <>
    {row.changes?.map(({ what, from, to }) => (
      <OneChange key={what} of={WHAT[what]} from={heldText(what, from)} to={heldText(what, to)} />
    ))}
    {row.ownChanges?.map(([at, from, to]) => (
      <OneChange key={at} of={ownColumns[at] ?? ''} from={from ?? NOTHING} to={to} />
    ))}
  </>
);

// Someone who is renamed is found by the name they have, not by the one they will have.
function nameOf({ displayName, changes }: ImportRow): string {
  const renamed = changes?.find(({ what }) => what === 'name');
  return renamed ? (renamed.from[0] ?? '') : displayName;
}

/** What a line says of a person, and why it cannot be used when it cannot. */
function LineOf({ row, ownColumns }: LineProps): JSX.Element {
  const name = nameOf(row);
  const rest = row.changes ? '' : restOf(row);
  return (
    <>
      <S.LineNumber>{C.lineLabel(row.line)}</S.LineNumber>
      <S.Who>
        <b>{name || row.email || C.EMPTY_LINE}</b>
        {name && row.email ? <span>{row.email}</span> : null}
      </S.Who>
      <S.Who>
        {row.reason ? <b>{C.reasonText(row)}</b> : null}
        {rest ? <span>{rest}</span> : null}
        <Changes row={row} ownColumns={ownColumns} />
      </S.Who>
    </>
  );
}

/** Some lines of the file, the first few until more are asked for. */
export const LineList = ({ ownColumns, ...props }: LineListProps): JSX.Element => (
  <MoreLines
    {...props}
    keyOf={({ line }) => line}
    lineOf={(row) => <LineOf row={row} ownColumns={ownColumns} />}
  />
);
