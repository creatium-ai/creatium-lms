'use client';

import type { OrgUnit } from '@open-lms/contracts';
import { Menu, type MenuEntry } from '@open-lms/maker-ui';
import { useState, type JSX } from 'react';
import { BY_HAND } from '../_actions/rules';
import { AddDialog } from './AddUnit';
import { DeleteUnit } from './DeleteUnit';
import { MoveDialog } from './MoveUnit';
import { RenameDialog } from './RenameUnit';

type Change = 'add' | 'rename' | 'move' | 'delete';

const changesOf = (open: (change: Change) => void): MenuEntry[] => [
  { id: 'rename', label: 'Rename', onSelect: () => open('rename') },
  { id: 'move', label: 'Move', onSelect: () => open('move') },
  { id: 'delete', label: 'Delete', danger: true, onSelect: () => open('delete') },
];

/** A team a sync keeps is changed where the sync reads from; it can still have others inside. */
const entriesOf = (unit: OrgUnit, open: (change: Change) => void): MenuEntry[] => {
  const add: MenuEntry = { id: 'add', label: 'Add a team inside', onSelect: () => open('add') };
  return unit.source === BY_HAND ? [add, ...changesOf(open)] : [add];
};

interface UnitMenuProps {
  unit: OrgUnit;
  /** Whether the page lists someone who manages the unit. */
  managed: boolean;
}

/** What is seldom done with a team: put another inside, change its name or place, or delete it. */
export function UnitMenu({ unit, managed }: UnitMenuProps): JSX.Element {
  const [open, setOpen] = useState<Change | null>(null);
  const close = (): void => setOpen(null);
  return (
    <>
      <Menu label={`More for ${unit.name}`} items={entriesOf(unit, setOpen)} />
      {open === 'add' ? <AddDialog parent={unit} onClose={close} /> : null}
      {open === 'rename' ? <RenameDialog unit={unit} onClose={close} /> : null}
      {open === 'move' ? <MoveDialog unit={unit} onClose={close} /> : null}
      <DeleteUnit unit={unit} managed={managed} open={open === 'delete'} onClose={close} />
    </>
  );
}
