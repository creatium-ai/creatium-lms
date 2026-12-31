import type { OwnField } from '@open-lms/contracts';
import { useState, type FormEvent } from 'react';
import { useSeen } from '../../../../_form/useSeen';
import { choicesQuestion, savedText, UNIQUE_QUESTION, type Question } from '../_copy/change';
import { cleaned, PARTS, valuesOf } from '../_state/change';
import type { FieldDraft } from '../_state/draft';
import type { FormOptions } from './useAddForm';
import { useDraft, type Draft } from './useDraft';
import { useSending, type Answer, type Sending } from './useSending';

/** What is asked before something goes for good, and what a yes does. */
export interface Asked {
  question: Question;
  confirm: () => void;
}

const MOVED = { kind: 'refused', reason: 'moved', requestId: null } as const;

interface EndingOptions extends Pick<FormOptions, 'changes' | 'onDone'> {
  field: OwnField;
  sending: Sending;
  refuse: Draft['refuse'];
}

/** How a save ends: done, refused, or with a question that sends the same once more. */
function useEnding({ field, sending, refuse, changes, onDone }: EndingOptions) {
  const [asked, ask] = useState<Asked | null>(null);
  const end = (answer: Answer, isAgain = false): void => {
    ask(null);
    if (answer?.kind === 'changed') {
      changes.say({ tone: 'done', text: savedText(answer.name) });
      onDone();
    } else if (answer?.kind === 'people') {
      const question = choicesQuestion(field.name, sending.named(answer.lost), isAgain);
      const confirm = async () => end(await sending.again(answer.peopleHash), true);
      ask({ question, confirm: () => void confirm() });
    } else if (answer) {
      refuse(answer.kind === 'refused' ? answer : MOVED);
    }
  };
  return { asked, ask, end };
}

/** The form that changes a field. What takes something from people is asked first. */
export function useChangeForm(options: FormOptions & { field: OwnField }) {
  const { field: now, others, changes, onDone } = options;
  // The page can be drawn again with someone else's change while the form is open.
  const [field] = useState(now);
  const seen = useSeen(valuesOf(field));
  const form = useDraft(valuesOf(field), others);
  const sending = useSending(field, changes);
  const { asked, ask, end } = useEnding({ field, sending, refuse: form.refuse, changes, onDone });
  const save = async (typed: FieldDraft): Promise<void> => {
    const { save: send, hear } = sending;
    const saved = await seen.save(typed, { parts: PARTS, send, hear });
    if (saved.answer === undefined) {
      // All is as it was.
      onDone();
    } else if (saved.theirs) {
      ask(null);
      form.set(saved.values);
    } else {
      end(saved.answer);
    }
  };
  const submit = (event: FormEvent): void => {
    event.preventDefault();
    const checked = form.check();
    const typed = checked && cleaned(checked);
    if (typed && field.isUnique && !typed.isUnique) {
      ask({ question: UNIQUE_QUESTION, confirm: () => void save(typed) });
    } else if (typed) {
      void save(typed);
    }
  };
  return { ...form, submit, theirs: seen.theirs, asked, forget: () => ask(null) };
}
