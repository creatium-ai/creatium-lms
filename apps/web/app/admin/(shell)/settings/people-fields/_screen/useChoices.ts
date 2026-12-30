import { OWN_FIELD_LIMITS } from '@open-lms/contracts';
import { useState } from 'react';
import { newId } from '../../../../../_ui/new-id';
import { choiceLabel, isNowAt, pastedText } from '../_copy/form';
import { pasted, type ChoiceDraft } from '../_state/draft';
import { useFocusOn } from './useFocusOn';

export const newChoice = (name = ''): ChoiceDraft => ({ key: newId(), name });

const inputOf = ({ key }: ChoiceDraft): string => `[data-choice="${key}"] input`;
const menuOf = ({ key }: ChoiceDraft): string => `[data-choice="${key}"] button`;
export const ADD_BUTTON = '[data-add-choice] button';

type ChoiceList = readonly ChoiceDraft[];

const without = (choices: ChoiceList, { key }: ChoiceDraft): ChoiceDraft[] =>
  choices.filter((one) => one.key !== key);

const placed = (choices: ChoiceList, choice: ChoiceDraft, at: number): ChoiceDraft[] => [
  ...choices.slice(0, at),
  choice,
  ...choices.slice(at),
];

/** Those that say something, with the pasted ones after them. */
function withPasted(choices: ChoiceList, text: string) {
  const filled = choices.filter(({ name }) => name.trim() !== '');
  const { names, twice, tooMany } = pasted(
    text,
    filled.map(({ name }) => name),
  );
  return {
    next: [...filled, ...names.map(newChoice)],
    text: pastedText(names.length, twice, tooMany),
  };
}

/** The ways to change the choices of a list, each with where the focus goes and what is said. */
export function useChoices(choices: ChoiceList, onChange: (choices: ChoiceDraft[]) => void) {
  const [said, say] = useState('');
  const focusOn = useFocusOn();
  const change = (next: ChoiceDraft[], focus: string, text = ''): void => {
    onChange(next);
    say(text);
    focusOn(focus);
  };
  return {
    choices,
    said,
    isFull: choices.length >= OWN_FIELD_LIMITS.options,
    rename: (choice: ChoiceDraft, name: string) =>
      onChange(choices.map((one) => (one.key === choice.key ? { ...one, name } : one))),
    /** A new empty one, at the end or right after `place`. */
    add: (place = choices.length - 1) => {
      const choice = newChoice();
      change(placed(choices, choice, place + 1), inputOf(choice));
    },
    move: (choice: ChoiceDraft, to: number) => {
      const name = choice.name.trim() || choiceLabel(to + 1);
      const next = placed(without(choices, choice), choice, to);
      change(next, menuOf(choice), isNowAt(name, to + 1, next.length));
    },
    remove: (choice: ChoiceDraft) => {
      const next = without(choices, choice);
      const beside = next[Math.min(choices.indexOf(choice), next.length - 1)];
      change(next, beside ? inputOf(beside) : ADD_BUTTON);
    },
    paste: (text: string) => {
      const { next, text: how } = withPasted(choices, text);
      change(next, ADD_BUTTON, how);
    },
  };
}

export type Choices = ReturnType<typeof useChoices>;
