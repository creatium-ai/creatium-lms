'use client';

import type { OrgUnit } from '@open-lms/contracts';
import { useState, type JSX } from 'react';
import type { Part } from '../../courses/_form/keep-parts';
import { quoted } from '../../courses/_form/their-changes';
import { SavedByOthers } from '../../../_form/SavedByOthers';
import { useSeen } from '../../../_form/useSeen';
import { DONE_COPY } from '../_copy/changes';
import { placeOf } from '../_copy/org-tree';
import { ChangeDialog } from '../_parts/ChangeDialog';
import { groupKeyOf } from '../_tree/tree-state';
import { useOrgTree } from '../_tree/TreeProvider';
import { heardOf } from './changed-by-others';
import { TO_TOP, type Place } from './move-options';
import { PlacePicker } from './PlacePicker';
import { useUnitChange } from './useUnitChange';

interface Placed {
  parentId: string | null;
  /** The units above it, in words. */
  place: string;
}
const PARTS: readonly Part<Placed>[] = [
  { label: 'Its place', fields: ['parentId'], say: ({ place }) => quoted(place) },
];
const placedAt = (unit: OrgUnit): Placed => ({ parentId: unit.parentId, place: placeOf(unit) });

/** Shows a moved unit where it is now. */
function useShowMoved(): (unit: OrgUnit) => void {
  const tree = useOrgTree();
  return (unit) => {
    const from = tree.now().placedIn[unit.id] ?? groupKeyOf(unit);
    tree.dispatch({ type: 'moved', unit, from });
    tree.announce(DONE_COPY.moved(unit.name, placeOf(unit)));
    void tree.reveal(unit);
  };
}

interface MoveProps {
  unit: OrgUnit;
  onClose: () => void;
}

function useMove({ unit, onClose }: MoveProps) {
  const show = useShowMoved();
  const [place, setPlace] = useState<Place>(null);
  const change = useUnitChange((moved) => {
    if (moved) {
      onClose();
      show(moved);
    }
  }, onClose);
  const seen = useSeen(placedAt(unit));
  const choose = (next: Place): void => {
    change.clear();
    setPlace(next);
  };
  const submit = (): void => {
    if (place !== null) {
      const parentId = place === TO_TOP ? null : place.id;
      void seen.save(
        { parentId, place: '' },
        {
          parts: PARTS,
          send: ({ was }) => change.run({ kind: 'move', id: unit.id, parentId, was: was.parentId }),
          hear: (result) => heardOf(result, placedAt),
        },
      );
    }
  };
  return { place, choose, change, submit, theirs: seen.theirs };
}

export function MoveDialog({ unit, onClose }: MoveProps): JSX.Element {
  const { place, choose, change, submit, theirs } = useMove({ unit, onClose });
  return (
    <ChangeDialog
      title={`Move ${unit.name}`}
      description="Everything under it moves with it."
      submitLabel="Move team"
      notReady={place === null}
      change={change}
      onSubmit={submit}
      onClose={onClose}
    >
      <PlacePicker unit={unit} place={place} onPlace={choose} />
      <SavedByOthers what="team" theirs={theirs} />
    </ChangeDialog>
  );
}
