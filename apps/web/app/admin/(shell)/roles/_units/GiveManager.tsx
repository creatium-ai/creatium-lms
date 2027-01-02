'use client';

import type { OrgUnit, Person, UnitRoleHolder } from '@open-lms/contracts';
import { ConfirmDialog } from '@open-lms/maker-ui';
import { useState, type JSX } from 'react';
import { BLOCK_COPY } from '../_copy/screen';
import * as C from '../_copy/units';
import { andTheirInvite } from '../../people/_copy/roles';
import type { Viewer } from '../../people/_person/rules';
import { nameOfPerson } from '../../people/_pick/people-search';
import { PersonPicker } from '../../people/_pick/PersonPicker';
import { giveManagerBlocked } from '../_rules/holders';
import * as S from '../_screen/styles';
import type { UnitChanges } from './useUnitChange';

export interface GiveManagerProps {
  unit: OrgUnit;
  /** Who manages the unit now, so one of them is not made a manager again. */
  managers: readonly UnitRoleHolder[];
  viewer: Viewer;
  changes: UnitChanges;
}

interface ManagerPick {
  person: Person;
  canConfirm: boolean;
}

/** Find a person, check they can be made a manager of this team, then confirm. */
export function GiveManager({ unit, managers, viewer, changes }: GiveManagerProps): JSX.Element {
  const [pick, setPick] = useState<ManagerPick | null>(null);
  const block = pick ? giveManagerBlocked(viewer, pick.person, managers) : null;
  if (pick && pick.canConfirm !== (block === null)) {
    // A refreshed decision cannot reopen a confirmation or turn a blocked pick into consent.
    setPick(null);
  }
  const choose = (person: Person | null) =>
    setPick(
      person ? { person, canConfirm: giveManagerBlocked(viewer, person, managers) === null } : null,
    );
  const give = async (selected: ManagerPick): Promise<void> => {
    const { person } = selected;
    await changes.run(person.id, nameOfPerson(person), 'give');
    setPick((current) => (current === selected ? null : current));
  };
  return (
    <S.Picker>
      <PersonPicker
        label={C.GIVE_MANAGER}
        picked={pick?.person ?? null}
        onPick={choose}
        error={block ? BLOCK_COPY[block] : null}
      />
      {pick?.canConfirm ? (
        <ConfirmDialog
          open={block === null}
          title={C.confirmManager(nameOfPerson(pick.person), unit.name)}
          message={andTheirInvite(C.CONFIRM_MANAGER_TEXT, pick.person)}
          confirmLabel={C.CONFIRM_MANAGER}
          loading={changes.pending !== null}
          onClose={() => setPick(null)}
          onConfirm={() => void give(pick)}
        />
      ) : null}
    </S.Picker>
  );
}
