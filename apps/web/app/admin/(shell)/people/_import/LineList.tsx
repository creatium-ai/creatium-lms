'use client';

import type { ImportChange, ImportRow } from '@open-lms/contracts';
import type { JSX } from 'react';
import { VisuallyHidden } from '../../../_ui/parts';
import * as C from '../_copy/import';
import { BECOMES, heldText, WHAT } from '../_copy/import-change';
import { LEARNER } from '../_copy/roles';
import { MoreLines, type MoreLinesProps } from './MoreLines';
import * as S from './styles';

export type LineListProps = Omit<MoreLinesProps<ImportRow>, 'keyOf' | 'lineOf'>;

// Someone added without a role is a learner. For any other line it is only what the file says.
const restOf = ({ team, role, outcome }: ImportRow): string =>
  [role || (outcome === 'new' ? LEARNER : ''), team].filter(Boolean).join(' · ');

const OneChange = ({ what, field, from, to }: ImportChange): JSX.Element => (
  <span>
    {field ?? WHAT[what]}: {heldText(what, from)} <span aria-hidden="true">→</span>{' '}
    <VisuallyHidden>{BECOMES} </VisuallyHidden>
    <b>{heldText(what, to)}</b>
  </span>
);

// Someone who is renamed is found by the name they have, not by the one they will have.
function nameOf({ displayName, changes }: ImportRow): string {
  const renamed = changes?.find(({ what }) => what === 'name');
  return renamed ? (renamed.from[0] ?? '') : displayName;
}

/** What a line says of a person, and why it cannot be used when it cannot. */
function LineOf({ row }: { row: ImportRow }): JSX.Element {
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
        {row.changes?.map((change) => (
          <OneChange key={change.field ?? change.what} {...change} />
        ))}
      </S.Who>
    </>
  );
}

/** Some lines of the file, the first few until more are asked for. */
export const LineList = (props: LineListProps): JSX.Element => (
  <MoreLines {...props} keyOf={({ line }) => line} lineOf={(row) => <LineOf row={row} />} />
);
