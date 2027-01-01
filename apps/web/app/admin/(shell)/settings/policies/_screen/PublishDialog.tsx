import { Button, Dialog, RadioGroup } from '@open-lms/maker-ui';
import { useState, type JSX } from 'react';
import { ASK, FORM } from '../_copy';
import { Soft } from './styles';
import type { PolicyFormState } from './usePolicyForm';

/** Said before people see new words, and asks who has to accept them. */
export function PublishDialog({ form }: { form: PolicyFormState }): JSX.Element {
  const { ask, draft, confirm } = form;
  const [again, setAgain] = useState('yes');
  const asks = ask.asked === 'next' && draft.mustAccept;
  return (
    <Dialog
      open={ask.open}
      phone="sheet"
      title={ask.asked === 'next' ? ASK.next : ASK.first}
      onClose={ask.close}
      actions={
        <>
          <Button variant="tertiary" onClick={ask.close}>
            {ASK.cancel}
          </Button>
          <Button onClick={() => confirm(asks ? again === 'yes' : undefined)}>
            {FORM.publish}
          </Button>
        </>
      }
    >
      {asks ? (
        <RadioGroup label={ASK.again} options={ASK.choices} value={again} onChange={setAgain} />
      ) : (
        <Soft>{draft.mustAccept ? ASK.everyone : ASK.reading}</Soft>
      )}
    </Dialog>
  );
}
