import {
  isReservedOwnFieldName,
  NewOwnFieldBody,
  oneSpelling,
  OWN_FIELD_LIMITS,
  type OwnFieldKind,
} from '@open-lms/contracts';
import { WRONG } from '../_copy/form';

export interface ChoiceDraft {
  /** Tells it apart from the others while its name changes. */
  key: string;
  name: string;
}

/** A field as it stands in the form. */
export interface FieldDraft {
  name: string;
  kind: OwnFieldKind;
  /** Kept when another kind is tried, and sent only for a list. */
  choices: readonly ChoiceDraft[];
  isUnique: boolean;
  managersSee: boolean;
}

export const EMPTY_DRAFT: FieldDraft = {
  name: '',
  kind: 'text',
  choices: [],
  isUnique: false,
  managersSee: false,
};

export interface DraftErrors {
  name?: string;
  /** About the list as a whole. */
  list?: string;
  /** By the key of the choice. */
  choices: Readonly<Record<string, string>>;
}

const inSmallLetters = (name: string): string => oneSpelling(name).toLowerCase();

/** An empty line of the form is no choice. */
const isFilled = ({ name }: ChoiceDraft): boolean => oneSpelling(name) !== '';

/** Stricter than `canBeSeen`: not one invisible character may be in it. */
const isAllowed = (name: string): boolean =>
  NewOwnFieldBody.safeParse({ name, kind: 'text' }).success;

function choiceError(name: string): string | undefined {
  if (oneSpelling(name).length > OWN_FIELD_LIMITS.optionName) {
    return WRONG.tooLong;
  }
  const list = { name: 'List', kind: 'choice', options: [name] };
  return NewOwnFieldBody.safeParse(list).success ? undefined : WRONG.unseen;
}

function nameError(name: string, others: readonly string[]): string | undefined {
  if (oneSpelling(name) === '') {
    return WRONG.noName;
  }
  if (!isAllowed(name)) {
    return WRONG.unseen;
  }
  if (isReservedOwnFieldName('person', name)) {
    return WRONG.reserved;
  }
  return others.some((other) => inSmallLetters(other) === inSmallLetters(name))
    ? WRONG.taken
    : undefined;
}

function choiceErrors(choices: readonly ChoiceDraft[]): Record<string, string> {
  const errors: Record<string, string> = {};
  const seen = new Set<string>();
  for (const { key, name } of choices.filter(isFilled)) {
    const said = inSmallLetters(name);
    const wrong = seen.has(said) ? WRONG.twice : choiceError(name);
    if (wrong) {
      errors[key] = wrong;
    }
    seen.add(said);
  }
  return errors;
}

/** What is wrong before anything is sent. `others`: the names of the other fields. */
export function checkDraft(draft: FieldDraft, others: readonly string[]): DraftErrors {
  const { name, kind, choices } = draft;
  const wrong = nameError(name, others);
  const isList = kind === 'choice';
  return {
    ...(wrong ? { name: wrong } : {}),
    ...(isList && !choices.some(isFilled) ? { list: WRONG.noChoice } : {}),
    choices: isList ? choiceErrors(choices) : {},
  };
}

export const isRight = ({ name, list, choices }: DraftErrors): boolean =>
  name === undefined && list === undefined && Object.keys(choices).length === 0;

/** What the API gets for a new field. `key` is the same for each try to make this one. */
export const bodyOf = (draft: FieldDraft, key: string): Omit<NewOwnFieldBody, 'about'> => ({
  name: oneSpelling(draft.name),
  kind: draft.kind,
  ...(draft.kind === 'choice' && {
    options: draft.choices.filter(isFilled).map(({ name }) => oneSpelling(name)),
  }),
  isUnique: draft.kind === 'text' && draft.isUnique,
  managersSee: draft.managersSee,
  key,
});

export interface Pasted {
  names: string[];
  /** Lines that are in the list already. */
  twice: number;
  /** Lines the list has no room for. */
  tooMany: number;
}

/** The choices of a pasted text, one for each line that is not in the list `before` it. */
export function pasted(text: string, before: readonly string[]): Pasted {
  const filled = before.filter((name) => oneSpelling(name) !== '');
  const seen = new Set(filled.map(inSmallLetters));
  const names: string[] = [];
  let twice = 0;
  for (const line of text.split(/\r\n|\r|\n/).map(oneSpelling)) {
    if (line === '') {
      continue;
    }
    if (seen.has(line.toLowerCase())) {
      twice += 1;
    } else {
      seen.add(line.toLowerCase());
      names.push(line);
    }
  }
  const room = Math.max(0, OWN_FIELD_LIMITS.options - filled.length);
  return { names: names.slice(0, room), twice, tooMany: Math.max(0, names.length - room) };
}
