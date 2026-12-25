'use client';

import { Fragment, type JSX } from 'react';
import { TREE_LABEL } from '../_copy/org-tree';
import { rowsOf, type Row } from './rows';
import { GroupEnd, TreeBox } from './card-styles';
import { groupOf, type TreeState } from './tree-state';
import { useOrgTree } from './TreeProvider';
import { GroupTreeRow, UnitTreeRow } from './TreeRow';
import { useTreeInput, type TreeInput } from './useTreeInput';

function tabStopOf(rows: readonly Row[], state: TreeState, selected: string | null): string | null {
  const has = (key: string | null): boolean => rows.some((row) => row.key === key);
  return [state.focused, selected].find(has) ?? rows[0]?.key ?? null;
}

interface AnyRowProps {
  row: Row;
  tabStop: boolean;
  run: TreeInput['run'];
}

function AnyRow({ row, tabStop, run }: AnyRowProps): JSX.Element | null {
  const { state, selected } = useOrgTree();
  if (row.kind !== 'unit') {
    const { kind, group } = row;
    const choose = (): void =>
      kind === 'loading' ? undefined : run({ kind: kind === 'more' ? 'more' : 'retry', group });
    return <GroupTreeRow row={row} tabStop={tabStop} onChoose={choose} />;
  }
  const unit = state.units[row.id];
  return unit ? (
    <UnitTreeRow
      row={row}
      unit={unit}
      standing={state.progress[row.id]}
      selected={selected === row.id}
      busy={groupOf(state, row.id).status === 'loading'}
      tabStop={tabStop}
      onChoose={() => run({ kind: 'select', id: row.id })}
      onToggle={() => run({ kind: row.expanded ? 'collapse' : 'expand', id: row.id })}
    />
  ) : null;
}

/** Whether the row before this one is deeper: the unit that was open above it ends here. */
const endsGroup = (rows: readonly Row[], index: number): boolean =>
  (rows[index - 1]?.level ?? 0) > (rows[index]?.level ?? 0);

/** The organisation as a tree with one tab stop, by the WAI-ARIA tree pattern. */
export function UnitTree(): JSX.Element {
  const { state, selected } = useOrgTree();
  const rows = rowsOf(state);
  const tabStop = tabStopOf(rows, state, selected);
  const { box, run, onKeyDown } = useTreeInput(rows, tabStop);
  return (
    <TreeBox ref={box} role="tree" aria-label={TREE_LABEL} onKeyDown={onKeyDown}>
      {rows.map((row, index) => (
        <Fragment key={row.key}>
          {endsGroup(rows, index) ? <GroupEnd role="presentation" /> : null}
          <AnyRow row={row} tabStop={row.key === tabStop} run={run} />
        </Fragment>
      ))}
    </TreeBox>
  );
}
