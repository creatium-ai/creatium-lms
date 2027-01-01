'use client';

import { Button, Menu, RowList } from '@open-lms/maker-ui';
import { useEffect, useState, type JSX } from 'react';
import { DUE_COPY } from '../_due/due-copy';
import { actionsFor, ASSIGN_COPY as C, showAllText } from './assign-copy';
import type { AssignedRow } from './model';
import * as S from './styles';
import type { Unassign } from './useUnassign';

/** How many are shown before "Show all": the page is about the course, not this list. */
export const SHOWN_FIRST = 5;

export interface AssignedListProps {
  rows: readonly AssignedRow[];
  more: boolean;
  unassign: Unassign;
  onChangeDue: (row: AssignedRow) => void;
}

type RowMenuProps = Pick<AssignedListProps, 'unassign' | 'onChangeDue'> & { row: AssignedRow };

const RowMenu = ({ row, unassign, onChangeDue }: RowMenuProps): JSX.Element => (
  <Menu
    label={actionsFor(row.name)}
    items={[
      { id: 'due', label: DUE_COPY.change, onSelect: () => onChangeDue(row) },
      { id: 'remove', label: C.remove, danger: true, onSelect: () => unassign.ask(row) },
    ]}
  />
);

/** The groups and teams that get the course, newest first. */
export function AssignedList(props: AssignedListProps): JSX.Element {
  const { rows, more, unassign, onChangeDue } = props;
  const [all, setAll] = useState(false);
  const { list } = unassign;
  useEffect(() => {
    if (all) {
      const actions = list.current?.querySelectorAll<HTMLButtonElement>('[aria-haspopup="menu"]');
      actions?.[SHOWN_FIRST]?.focus();
    }
  }, [all, list]);

  const shown = all ? rows : rows.slice(0, SHOWN_FIRST);
  return (
    <S.List ref={list} tabIndex={-1}>
      {rows.length === 0 ? (
        <S.Text>{C.empty}</S.Text>
      ) : (
        <RowList
          aria-label={C.list}
          items={shown.map((row) => ({
            key: row.id,
            title: row.name,
            caption: row.caption,
            badge:
              row.category === undefined ? (
                <RowMenu row={row} unassign={unassign} onChangeDue={onChangeDue} />
              ) : undefined,
          }))}
        />
      )}
      {shown.length < rows.length ? (
        <Button size="sm" variant="secondary" onClick={() => setAll(true)}>
          {showAllText(rows.length)}
        </Button>
      ) : null}
      {more && all ? <S.Text>{C.more}</S.Text> : null}
    </S.List>
  );
}
