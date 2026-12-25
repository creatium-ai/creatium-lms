'use client';

import type { OrgUnit, OrgUnitKind } from '@open-lms/contracts';
import { Button, PlusIcon, RadioGroup, type RadioOption } from '@open-lms/maker-ui';
import { useState, type JSX } from 'react';
import { DONE_COPY } from '../_copy/changes';
import { KIND_LABELS } from '../_copy/org-tree';
import { ChangeDialog } from '../_parts/ChangeDialog';
import { Fold } from '../_parts/Fold';
import { useOrgTree } from '../_tree/TreeProvider';
import { useName } from './useName';
import { useUnitChange } from './useUnitChange';

const KINDS: RadioOption[] = [
  { value: 'team', label: KIND_LABELS.team },
  { value: 'division', label: KIND_LABELS.division, description: 'For a part with teams inside.' },
];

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

/** A new team, or a division: the kind is behind an arrow, as most of them are teams. */
export function AddDialog({ parent, onClose }: AddDialogProps): JSX.Element {
  const show = useShowAdded();
  const [kind, setKind] = useState<OrgUnitKind>('team');
  const change = useUnitChange((unit) => {
    if (unit) {
      onClose();
      void show(unit);
    }
  }, onClose);
  const { name, check, field } = useName('', change);
  const submit = (): void => {
    if (check()) {
      void change.run({ kind: 'create', name, unitKind: kind, parentId: parent?.id ?? null });
    }
  };
  return (
    <ChangeDialog
      title={parent ? `Add a team in ${parent.name}` : 'Add a team'}
      submitLabel="Add"
      change={change}
      onSubmit={submit}
      onClose={onClose}
    >
      {field}
      {/* The API takes no division under a team, so there is nothing to choose there. */}
      {parent?.kind === 'team' ? null : (
        <Fold title="Kind" line={KIND_LABELS[kind]}>
          <RadioGroup
            aria-label="Kind"
            options={KINDS}
            value={kind}
            disabled={change.busy}
            onChange={(value) => setKind(value === 'team' ? 'team' : 'division')}
          />
        </Fold>
      )}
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
