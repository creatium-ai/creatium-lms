import type { OwnFieldKind } from '@open-lms/contracts';
import { useState } from 'react';
import type { Refused } from '../_actions/outcome';
import { reasonText, type FieldReason } from '../_copy/reasons';
import { checkDraft, isRight, type DraftErrors, type FieldDraft } from '../_state/draft';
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

/** What is in the form, and the ways to change it. */
function useTyped(opened: FieldDraft) {
  const [draft, setDraft] = useState(opened);
  const set = (change: Partial<FieldDraft>) => setDraft((before) => ({ ...before, ...change }));
  const setKind = (kind: OwnFieldKind) => setDraft((before) => withLine({ ...before, kind }));
  const choices = useChoices(draft.choices, (next) => set({ choices: next }));
  return { draft, set, setKind, choices };
}

/**
 * A field in the form, and what is wrong with it. `others`: the names of the other fields as the
 * form opened, as a try without an answer may have put this one in the list since.
 */
export function useDraft(opened: FieldDraft, others: readonly string[]) {
  const [taken] = useState(others);
  const typed = useTyped(opened);
  const [errors, setErrors] = useState(RIGHT);
  const [problem, setProblem] = useState<string | null>(null);
  const focusOn = useFocusOn();
  const show = (wrong: DraftErrors, asked: FieldDraft): void => {
    setErrors(wrong);
    if (!isRight(wrong)) {
      focusOn(firstWrong(wrong, asked));
    }
  };
  /** The field to send, or null when something is wrong with it, which is shown then. */
  const check = (): FieldDraft | null => {
    const asked = withLine(typed.draft);
    const wrong = atLines(checkDraft(asked, taken), asked);
    typed.set(asked);
    setProblem(null);
    show(wrong, asked);
    return isRight(wrong) ? asked : null;
  };
  const refuse = ({ reason, requestId }: Refused): void => {
    const said = reasonText(reason, requestId);
    if (AT_THE_NAME.has(reason)) {
      show({ name: said, choices: {} }, typed.draft);
    } else {
      setProblem(said);
    }
  };
  return { ...typed, errors, problem, check, refuse };
}

export type Draft = ReturnType<typeof useDraft>;
