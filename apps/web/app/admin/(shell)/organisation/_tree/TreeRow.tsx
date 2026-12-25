'use client';

import type { OrgUnit } from '@open-lms/contracts';
import {
  AlertIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  PlusIcon,
  Spinner,
} from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { VisuallyHidden } from '../../../_ui/parts';
import { defaultPictureOf } from '../../courses/_cover/picture';
import { insideCount, peopleNumber, ROW_COPY, rowWords } from '../_copy/org-tree';
import type { Standing } from '../_data/unit-page';
import { RowProgress } from './RowProgress';
import type { GroupRow, UnitRow } from './rows';
import { Chevron, Picture, RowBox, RowCount, RowName } from './card-styles';

interface RowProps {
  /** Whether this row holds the tree's one tab stop. */
  tabStop: boolean;
  onChoose: () => void;
}

export interface UnitTreeRowProps extends RowProps {
  row: UnitRow;
  unit: OrgUnit;
  /** How far the unit is; left out where that is not known. */
  standing?: Standing;
  selected: boolean;
  busy: boolean;
  onToggle: () => void;
}

/** What a mouse or a thumb opens a unit with; empty for a unit with nothing inside. */
function RowChevron({
  expanded,
  onToggle,
}: Pick<UnitRow, 'expanded'> & Pick<UnitTreeRowProps, 'onToggle'>): JSX.Element {
  return (
    <Chevron
      aria-hidden
      onClick={(event) => {
        if (expanded !== null) {
          event.stopPropagation();
          onToggle();
        }
      }}
    >
      {expanded === true ? <ChevronDownIcon /> : null}
      {expanded === false ? <ChevronRightIcon /> : null}
    </Chevron>
  );
}

export function UnitTreeRow(props: UnitTreeRowProps): JSX.Element {
  const { row, unit, standing, selected, busy, tabStop, onChoose, onToggle } = props;
  const words = rowWords(unit);
  const shown = row.expanded === true ? undefined : standing;
  return (
    <RowBox
      role="treeitem"
      data-row={row.key}
      aria-level={row.level}
      aria-posinset={row.posinset}
      aria-setsize={row.setsize}
      aria-expanded={row.expanded ?? undefined}
      aria-selected={selected}
      aria-busy={busy || undefined}
      tabIndex={tabStop ? 0 : -1}
      onClick={onChoose}
    >
      <RowChevron expanded={row.expanded} onToggle={onToggle} />
      {row.expanded === true ? null : <Picture src={defaultPictureOf(unit.name)} alt="" />}
      <RowName>{unit.name}</RowName>
      {/* The row's name is what it shows, with words around it, so asking for it by voice works. */}
      <RowCount>
        <VisuallyHidden>{words.kind}</VisuallyHidden>
        {peopleNumber(unit.memberCount)}
        {words.people}
        {unit.childCount > 0 ? <span aria-hidden>{insideCount(unit)}</span> : null}
      </RowCount>
      {shown ? <RowProgress standing={shown} countsInside={unit.childCount > 0} /> : null}
    </RowBox>
  );
}

const ROW_ICONS = { loading: <Spinner />, failed: <AlertIcon />, more: <PlusIcon /> };

/** A group that is loading, failed, or has more units: a row, because a tree may hold nothing else. */
export function GroupTreeRow({
  row,
  tabStop,
  onChoose,
}: RowProps & { row: GroupRow }): JSX.Element {
  return (
    <RowBox
      role="treeitem"
      data-row={row.key}
      aria-level={row.level}
      aria-selected={false}
      aria-disabled={row.kind === 'loading' || undefined}
      tabIndex={tabStop ? 0 : -1}
      onClick={onChoose}
    >
      <Chevron aria-hidden>{ROW_ICONS[row.kind]}</Chevron>
      <RowName>{ROW_COPY[row.kind]}</RowName>
    </RowBox>
  );
}
