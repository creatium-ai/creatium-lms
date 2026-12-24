'use client';

import type { OrgUnit, Person } from '@open-lms/contracts';
import { Button, Dialog, PlusIcon } from '@open-lms/maker-ui';
import { useState, type JSX } from 'react';
import { nameOfPerson } from '../../people/_pick/people-search';
import { PersonPicker } from '../../people/_pick/PersonPicker';
import { addTitle, MEMBER_COPY } from '../_copy/members';
import { ChangeError } from '../_parts/ChangeError';
import { Stack } from '../_tree/styles';
import type { MemberChanges } from './useMemberChange';

interface AddMemberProps {
  unit: OrgUnit;
  changes: MemberChanges;
}

/** Finds one person and places them in the team. It stays open while trying again may work. */
function AddDialog({
  unit,
  changes,
  onClose,
}: AddMemberProps & { onClose: () => void }): JSX.Element {
  const [picked, setPicked] = useState<Person | null>(null);
  const [failed, setFailed] = useState(false);
  const deactivated = picked?.status === 'deactivated';
  const pick = (person: Person | null): void => {
    setPicked(person);
    setFailed(false);
  };
  const add = async (person: Person): Promise<void> => {
    const outcome = await changes.run({ id: person.id, name: nameOfPerson(person) }, 'add');
    if (outcome === 'try_again') {
      setFailed(true);
    } else if (outcome !== null) {
      onClose();
    }
  };
  return (
    <Dialog
      open
      phone="sheet"
      busy={changes.busy}
      title={addTitle(unit.name)}
      description={MEMBER_COPY.addHint}
      onClose={onClose}
      actions={
        <>
          <Button variant="tertiary" disabled={changes.busy} onClick={onClose}>
            {MEMBER_COPY.cancel}
          </Button>
          <Button
            loading={changes.busy}
            disabled={picked === null || deactivated}
            onClick={() => (picked ? void add(picked) : undefined)}
          >
            {MEMBER_COPY.addSubmit}
          </Button>
        </>
      }
    >
      <Stack>
        <PersonPicker
          label={MEMBER_COPY.person}
          picked={picked}
          onPick={pick}
          error={deactivated ? MEMBER_COPY.deactivated : null}
        />
        <ChangeError error={failed ? (changes.answer?.text ?? null) : null} />
      </Stack>
    </Dialog>
  );
}

interface AddButtonProps extends AddMemberProps {
  open: boolean;
  onOpen: (open: boolean) => void;
}

/** The page's main button, and the dialog it opens. */
export function AddMember({ unit, changes, open, onOpen }: AddButtonProps): JSX.Element {
  return (
    <>
      <Button startIcon={<PlusIcon />} onClick={() => onOpen(true)}>
        {MEMBER_COPY.add}
      </Button>
      {open ? <AddDialog unit={unit} changes={changes} onClose={() => onOpen(false)} /> : null}
    </>
  );
}
