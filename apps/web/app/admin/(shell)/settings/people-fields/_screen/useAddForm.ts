import { useState, type FormEvent } from 'react';
import { newId } from '../../../../../_ui/new-id';
import type { Changes } from '../../sign-in/_screen/useChanges';
import { addFieldAction } from '../_actions/actions';
import { reasonText } from '../_copy/reasons';
import { addedText } from '../_copy/screen';
import { bodyOf, EMPTY_DRAFT } from '../_state/draft';
import { useDraft } from './useDraft';

export interface FormOptions {
  /** The names that other fields have. */
  others: readonly string[];
  changes: Changes;
  onDone: () => void;
}

/** The form that makes a field. */
export function useAddForm({ others, changes, onDone }: FormOptions) {
  const form = useDraft(EMPTY_DRAFT, others);
  // The same for each try, so that a lost answer never makes two.
  const [key, setKey] = useState(newId);
  const submit = async (event: FormEvent): Promise<void> => {
    event.preventDefault();
    const asked = form.check();
    if (!asked) {
      return;
    }
    const result = await changes.run(() => addFieldAction(bodyOf(asked, key)));
    if (result?.kind === 'refused' && result.reason === 'made_otherwise') {
      // It is in the list, as the lost try had it. This form can only make another one.
      changes.say({ tone: 'problem', text: reasonText(result.reason, null) });
      onDone();
    } else if (result?.kind === 'refused') {
      if (result.reason === 'made_and_gone') {
        setKey(newId());
      }
      form.refuse(result);
    } else if (result) {
      changes.say({ tone: 'done', text: addedText(result.name) });
      onDone();
    }
  };
  return { ...form, submit: (event: FormEvent) => void submit(event) };
}
