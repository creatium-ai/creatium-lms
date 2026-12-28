'use client';

import type { OrgUnit } from '@open-lms/contracts';
import { Button, PlusIcon } from '@open-lms/maker-ui';
import { useState, type JSX } from 'react';
import { DONE_COPY } from '../_copy/changes';
import { ChangeDialog } from '../_parts/ChangeDialog';
import { useOrgTree } from '../_tree/TreeProvider';
import { useName } from './useName';
import { useUnitChange } from './useUnitChange';

/** Shows an added unit in the tree, then opens its card. */
function useShowAdded(): (unit: OrgUnit) => Promise<void> {
  const tree = useOrgTree();
  return async (unit) => {
    tree.dispatch({ type: 'added', unit });
    tree.announce(DONE_COPY.added(unit.name));
    await tree.reveal(unit);
    tree.select(unit.id);
    tree.focusTree();
  };
}

interface AddDialogProps {
  parent: OrgUnit | null;
  onClose: () => void;
}

/** A team can be added at the top, in a division or in another team. */
export function AddDialog({ parent, onClose }: AddDialogProps): JSX.Element {
  const show = useShowAdded();
  const change = useUnitChange((unit) => {
    if (unit) {
      onClose();
      void show(unit);
    }
  }, onClose);
  const { name, check, field } = useName('', change);
  const submit = (): void => {
    if (check()) {
      void change.run({ kind: 'create', name, unitKind: 'team', parentId: parent?.id ?? null });
    }
  };
  return (
    <ChangeDialog
      title={parent ? `Add a team in ${parent.name}` : 'Add a team'}
      submitLabel="Add"
      hideClose
      change={change}
      onSubmit={submit}
      onClose={onClose}
    >
      {field}
    </ChangeDialog>
  );
}

/** The main button of the list: a new team at the top. Inside a team its menu has the same. */
export function AddUnit(): JSX.Element {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button startIcon={<PlusIcon />} onClick={() => setOpen(true)}>
        Add team
      </Button>
      {open ? <AddDialog parent={null} onClose={() => setOpen(false)} /> : null}
    </>
  );
}
