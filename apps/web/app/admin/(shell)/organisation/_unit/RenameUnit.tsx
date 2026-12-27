'use client';

import type { OrgUnit } from '@open-lms/contracts';
import type { JSX } from 'react';
import type { Part } from '../../courses/_form/keep-parts';
import { quoted } from '../../courses/_form/their-changes';
import { SavedByOthers } from '../../../_form/SavedByOthers';
import { useSeen } from '../../../_form/useSeen';
import { DONE_COPY } from '../_copy/changes';
import { ChangeDialog } from '../_parts/ChangeDialog';
import { useOrgTree } from '../_tree/TreeProvider';
import { heardOf } from './changed-by-others';
import { useName } from './useName';
import { useUnitChange } from './useUnitChange';

interface Named {
  name: string;
}
const PARTS: readonly Part<Named>[] = [
  { label: 'Name', fields: ['name'], say: ({ name }) => quoted(name) },
];
const nameOf = ({ name }: OrgUnit): Named => ({ name });

interface RenameProps {
  unit: OrgUnit;
  onClose: () => void;
}

function useRename({ unit, onClose }: RenameProps) {
  const tree = useOrgTree();
  const change = useUnitChange((renamed) => {
    if (renamed) {
      tree.dispatch({ type: 'saved', unit: renamed });
      tree.announce(DONE_COPY.renamed(renamed.name));
      onClose();
    }
  }, onClose);
  const { name, check, field } = useName(unit.name, change);
  const seen = useSeen(nameOf(unit));
  const submit = (): void => {
    const typed = { name: name.trim() };
    if (seen.changeOf(typed, PARTS) === null) {
      onClose();
    } else if (check()) {
      void seen.save(typed, {
        parts: PARTS,
        send: ({ was }) => change.run({ kind: 'rename', id: unit.id, ...typed, was: was.name }),
        hear: (result) => heardOf(result, nameOf),
      });
    }
  };
  return { change, field, submit, theirs: seen.theirs };
}

export function RenameDialog({ unit, onClose }: RenameProps): JSX.Element {
  const { change, field, submit, theirs } = useRename({ unit, onClose });
  return (
    <ChangeDialog
      title={`Rename ${unit.name}`}
      submitLabel="Save name"
      change={change}
      onSubmit={submit}
      onClose={onClose}
    >
      {field}
      <SavedByOthers what="team" theirs={theirs} />
    </ChangeDialog>
  );
}
