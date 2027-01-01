import { Button, Dialog, RadioGroup } from '@open-lms/maker-ui';
import { useState, type JSX } from 'react';
import { ASK, FORM } from '../_copy';
import { Soft } from './styles';
import type { PolicyFormState, PublishAsk } from './usePolicyForm';

/** What is said when there is nothing to choose. */
function whatHappens(asked: PublishAsk | null, mustAccept: boolean): string {
  if (asked === 'turnedOn') {
    return ASK.others;
  }
  return mustAccept ? ASK.everyone : ASK.reading;
}

/** Said before people see new words, and asks who has to accept them. */
export function PublishDialog({ form }: { form: PolicyFormState }): JSX.Element {
  const { ask, draft, confirm } = form;
  const [again, setAgain] = useState('yes');
  const asks = ask.asked === 'next' && draft.mustAccept;
  return (
    <Dialog
      open={ask.open}
      phone="sheet"
      title={ASK[ask.asked ?? 'first']}
      onClose={ask.close}
      actions={
        <>
          <Button variant="tertiary" onClick={ask.close}>
            {ASK.cancel}
          </Button>
          <Button onClick={() => confirm(asks ? again === 'yes' : undefined)}>
            {ask.asked === 'turnedOn' ? ASK.askThem : FORM.publish}
          </Button>
        </>
      }
    >
      {asks ? (
        <RadioGroup label={ASK.again} options={ASK.choices} value={again} onChange={setAgain} />
      ) : (
        <Soft>{whatHappens(ask.asked, draft.mustAccept)}</Soft>
      )}
    </Dialog>
  );
}
