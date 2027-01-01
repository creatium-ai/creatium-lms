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

type AddDialogProps = AddMemberProps & { onClose: () => void };

/** Who is picked, and placing them. The dialog stays open while trying again may work. */
function useAdding({ changes, onClose }: AddDialogProps) {
  const [picked, setPicked] = useState<Person | null>(null);
  const [failed, setFailed] = useState(false);
  const pick = (person: Person | null): void => {
    setPicked(person);
    setFailed(false);
  };
  const add = async (): Promise<void> => {
    if (!picked) {
      return;
    }
    const outcome = await changes.run({ id: picked.id, name: nameOfPerson(picked) }, 'add');
    if (outcome === 'try_again') {
      setFailed(true);
    } else if (outcome !== null) {
      onClose();
    }
  };
  return { picked, pick, add, error: failed ? (changes.answer?.text ?? null) : null };
}

interface AddActionsProps {
  busy: boolean;
  ready: boolean;
  onAdd: () => void;
  onClose: () => void;
}

function AddActions({ busy, ready, onAdd, onClose }: AddActionsProps): JSX.Element {
  return (
    <>
      <Button variant="tertiary" disabled={busy} onClick={onClose}>
        {MEMBER_COPY.cancel}
      </Button>
      <Button loading={busy} disabled={!ready} onClick={onAdd}>
        {MEMBER_COPY.addSubmit}
      </Button>
    </>
  );
}

/** Finds one person and places them in the team. */
function AddDialog(props: AddDialogProps): JSX.Element {
  const { unit, changes, onClose } = props;
  const { picked, pick, add, error } = useAdding(props);
  const deactivated = picked?.status === 'deactivated';
  const ready = picked !== null && !deactivated;
  return (
    <Dialog
      open
      phone="sheet"
      busy={changes.busy}
      title={addTitle(unit.name)}
      description={MEMBER_COPY.addHint}
      onClose={onClose}
      actions={
        <AddActions busy={changes.busy} ready={ready} onAdd={() => void add()} onClose={onClose} />
      }
    >
      <Stack>
        <PersonPicker
          checkEligibility
          label={MEMBER_COPY.person}
          picked={picked}
          onPick={pick}
          error={deactivated ? MEMBER_COPY.deactivated : null}
        />
        <ChangeError error={error} />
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
