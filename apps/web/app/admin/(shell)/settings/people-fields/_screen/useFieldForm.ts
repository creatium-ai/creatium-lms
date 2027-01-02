import type { OwnFieldKind } from '@open-lms/contracts';
import { useState, type FormEvent } from 'react';
import { newId } from '../../../../../_ui/new-id';
import type { Changes } from '../../sign-in/_screen/useChanges';
import { addFieldAction } from '../_actions/actions';
import type { Refused } from '../_actions/outcome';
import { reasonText, type FieldReason } from '../_copy/reasons';
import { addedText } from '../_copy/screen';
import {
  bodyOf,
  checkDraft,
  EMPTY_DRAFT,
  isRight,
  type DraftErrors,
  type FieldDraft,
} from '../_state/draft';
import { newChoice, useChoices } from './useChoices';
import { useFocusOn } from './useFocusOn';

const RIGHT: DraftErrors = { choices: {} };
const AT_THE_NAME: ReadonlySet<FieldReason> = new Set(['name_taken', 'name_reserved']);
const NAME_INPUT = 'input[data-field-name]';

/** Where the first thing is that is wrong. */
function firstWrong({ name, choices }: DraftErrors, draft: FieldDraft): string {
  const wrong = draft.choices.find(({ key }) => choices[key] !== undefined);
  return name || !wrong ? NAME_INPUT : `[data-choice="${wrong.key}"] input`;
}

/** A list always has a line to type in, and what is wrong with the list is said there. */
function withLine(draft: FieldDraft): FieldDraft {
  return draft.kind === 'choice' && draft.choices.length === 0
    ? { ...draft, choices: [newChoice()] }
    : draft;
}

function atLines({ list, ...errors }: DraftErrors, { choices: [first] }: FieldDraft): DraftErrors {
  return list && first ? { ...errors, choices: { [first.key]: list } } : errors;
}

/** What is in the form, and what is wrong with it. */
function useDraft() {
  const [draft, setDraft] = useState(EMPTY_DRAFT);
  const [errors, setErrors] = useState(RIGHT);
  const [problem, setProblem] = useState<string | null>(null);
  const focusOn = useFocusOn();
  const set = (change: Partial<FieldDraft>) => setDraft((before) => ({ ...before, ...change }));
  const show = (wrong: DraftErrors, asked: FieldDraft): void => {
    setErrors(wrong);
    if (!isRight(wrong)) {
      focusOn(firstWrong(wrong, asked));
    }
  };
  const setKind = (kind: OwnFieldKind) => setDraft((before) => withLine({ ...before, kind }));
  const choices = useChoices(draft.choices, (next) => set({ choices: next }));
  return { draft, errors, problem, setProblem, set, setKind, show, choices };
}

export interface FieldFormOptions {
  /** The names that other fields have. */
  others: readonly string[];
  changes: Changes;
  onDone: () => void;
}

/** The form that makes a field. */
export function useFieldForm({ others: now, changes, onDone }: FieldFormOptions) {
  const { setProblem, show, ...form } = useDraft();
  // The same for each try, so that a lost answer never makes two.
  const [key, setKey] = useState(newId);
  // As the form opened: a try without an answer may have put this one in the list.
  const [others] = useState(now);
  const hear = ({ reason, requestId }: Refused, asked: FieldDraft): void => {
    if (AT_THE_NAME.has(reason)) {
      show({ name: reasonText(reason, null), choices: {} }, asked);
      return;
    }
    if (reason === 'made_otherwise') {
      changes.say({ tone: 'problem', text: reasonText(reason, null) });
      onDone();
      return;
    }
    if (reason === 'made_and_gone') {
      setKey(newId());
    }
    setProblem(reasonText(reason, requestId));
  };
  const submit = async (event: FormEvent): Promise<void> => {
    event.preventDefault();
    const asked = withLine(form.draft);
    const wrong = atLines(checkDraft(asked, others), asked);
    form.set(asked);
    setProblem(null);
    show(wrong, asked);
    if (!isRight(wrong)) {
      return;
    }
    const result = await changes.run(() => addFieldAction(bodyOf(asked, key)));
    if (result?.kind === 'refused') {
      hear(result, asked);
    } else if (result) {
      changes.say({ tone: 'done', text: addedText(result.name) });
      onDone();
    }
  };
  return { ...form, submit: (event: FormEvent) => void submit(event) };
}

export type FieldForm = ReturnType<typeof useFieldForm>;
