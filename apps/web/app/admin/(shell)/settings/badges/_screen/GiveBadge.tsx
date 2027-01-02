import type { Person } from '@open-lms/contracts';
import { Button, Dialog, PlusIcon } from '@open-lms/maker-ui';
import { useState, type JSX } from 'react';
import { nameOfPerson } from '../../../people/_pick/people-search';
import { PersonPicker } from '../../../people/_pick/PersonPicker';
import { GIVE } from '../_copy';
import type { Holders } from './useHolders';

interface GiveDialogProps {
  holders: Holders;
  onClose: () => void;
}

/** Finds one person and gives them the badge. What came of it is said on the page. */
function GiveDialog({ holders, onClose }: GiveDialogProps): JSX.Element {
  const [picked, setPicked] = useState<Person | null>(null);
  const { pending } = holders.changes;
  const isOff = picked?.status === 'deactivated';
  const give = async (): Promise<void> => {
    if (picked) {
      await holders.give({ id: picked.id, name: nameOfPerson(picked) });
      onClose();
    }
  };
  return (
    <Dialog
      open
      phone="sheet"
      busy={pending}
      title={GIVE.title}
      description={GIVE.hint}
      onClose={onClose}
      actions={
        <>
          <Button variant="tertiary" disabled={pending} onClick={onClose}>
            {GIVE.cancel}
          </Button>
          <Button loading={pending} disabled={!picked || isOff} onClick={() => void give()}>
            {GIVE.submit}
          </Button>
        </>
      }
    >
      <PersonPicker
        label={GIVE.person}
        picked={picked}
        onPick={setPicked}
        error={isOff ? GIVE.turnedOff : null}
      />
    </Dialog>
  );
}

/** Secondary, because Save is the one dark button of the page. */
export function GiveBadge({ holders }: { holders: Holders }): JSX.Element {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="secondary" startIcon={<PlusIcon />} onClick={() => setOpen(true)}>
        {GIVE.button}
      </Button>
      {open ? <GiveDialog holders={holders} onClose={() => setOpen(false)} /> : null}
    </>
  );
}
