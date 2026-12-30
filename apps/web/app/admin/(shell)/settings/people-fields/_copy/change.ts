import type { OwnField } from '@open-lms/contracts';
import { quoted } from '../../../courses/_form/their-changes';

export const changeTitle = (name: string): string => `Change ${name}`;
export const SAVE = { submit: 'Save', busy: 'Saving' } as const;
export const savedText = (name: string): string => `${name} was saved.`;
export const RENAMING =
  'A new name for a choice is shown for everybody who has it. A choice you remove is taken away from them.';
export const UNIQUE_NOW = 'Once this is off, you cannot turn it on again.';

const people = (count: number): string => `${count} ${count === 1 ? 'person' : 'people'}`;
const have = (count: number): string => `${people(count)} ${count === 1 ? 'has' : 'have'}`;
const FOR_GOOD = 'This cannot be undone.';
const OTHERS_BY_NOW = 'It is about other people by now, so nothing was changed. ';

export interface Question {
  title: string;
  message: string;
  /** Said one under the other, below the message. */
  lines: readonly string[];
  confirm: string;
}

export const UNIQUE_QUESTION: Question = {
  title: 'Let people have the same one?',
  message: 'Two people can then have the same one. You cannot turn it on again.',
  lines: [],
  confirm: 'Turn it off',
};

export interface LostChoice {
  name: string;
  people: number;
}

/** Before choices go that people have. `isAgain`: others have them since it was asked. */
export function choicesQuestion(
  field: string,
  lost: readonly LostChoice[],
  isAgain: boolean,
): Question {
  const [first] = lost;
  const count = lost.reduce((sum, one) => sum + one.people, 0);
  const each = lost.map((one) => `${have(one.people)} ${quoted(one.name)}.`);
  const isOne = lost.length === 1;
  const them = count === 1 ? 'This person' : 'They';
  const who = isOne ? `${each.join('')} ${them}` : 'Whoever has one of them';
  return {
    title: first && isOne ? `Delete ${quoted(first.name)}?` : 'Delete these choices?',
    message: `${isAgain ? OTHERS_BY_NOW : ''}${who} will then have nothing in ${field}. ${FOR_GOOD}`,
    lines: isOne ? [] : each,
    confirm: count > 0 ? `Delete for ${people(count)}` : 'Delete',
  };
}

/** Before a field goes, with what people have in it. */
export function deleteQuestion(
  { name }: Pick<OwnField, 'name'>,
  count: number,
  isAgain: boolean,
): Question {
  const them = count === 1 ? 'for this person' : 'for all of them';
  const said =
    count === 0
      ? 'Nobody has anything in this field.'
      : `${have(count)} something in this field. It is deleted ${them}.`;
  return {
    title: `Delete ${name}?`,
    message: `${isAgain ? OTHERS_BY_NOW : ''}${said} ${FOR_GOOD}`,
    lines: [],
    confirm: count === 0 ? 'Delete field' : `Delete for ${people(count)}`,
  };
}

export const deletedText = (name: string): string => `${name} was deleted.`;
