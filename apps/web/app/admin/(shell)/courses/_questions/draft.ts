import { AddQuestionBody, type Question, type QuestionKind } from '@open-lms/contracts';
import { newId } from '../../../../_ui/new-id';
import { ERRORS, FORM_COPY } from './copy';

export interface DraftOption {
  key: string;
  /** The id of a saved one, which it keeps. */
  id?: string;
  text: string;
  right: boolean;
}

/** A question as it stands in the form. What another kind needs stays while the kind is changed. */
export interface Draft {
  kind: QuestionKind;
  text: string;
  options: readonly DraftOption[];
  /** For true or false: null until it is chosen. */
  truth: boolean | null;
  /** One on each line. */
  accepted: string;
  explanation: string;
  category: string;
}

export const newOption = (): DraftOption => ({ key: newId(), text: '', right: false });
const twoEmpty = () => [newOption(), newOption()];

export const newDraft = (): Draft => ({
  kind: 'single',
  text: '',
  options: twoEmpty(),
  truth: null,
  accepted: '',
  explanation: '',
  category: '',
});

/** As it is saved, or for a copy: the same words, with answers of its own. */
export function draftOf(question: Question, isCopy: boolean): Draft {
  const { kind, options } = question;
  const isTruth = kind === 'true_false';
  return {
    kind,
    text: question.text,
    options:
      isTruth || kind === 'text'
        ? twoEmpty()
        : options.map(({ id, text, right }) => ({
            key: id,
            ...(isCopy ? {} : { id }),
            text,
            right,
          })),
    truth: isTruth ? options[0]?.right === true : null,
    accepted: question.accepted.join('\n'),
    explanation: question.explanation ?? '',
    category: question.category ?? '',
  };
}

const optionsOf = ({ kind, options, truth }: Draft) => {
  if (kind === 'text') {
    return [];
  }
  return kind === 'true_false'
    ? [
        { text: FORM_COPY.yes, right: truth === true },
        { text: FORM_COPY.no, right: truth === false },
      ]
    : options.filter(({ text }) => text.trim() !== '').map(({ key: _, ...option }) => option);
};

/** What is sent. A line or an answer that was left empty is not one. */
export const bodyOf = (draft: Draft) => ({
  kind: draft.kind,
  text: draft.text,
  options: optionsOf(draft),
  accepted:
    draft.kind === 'text' ? draft.accepted.split('\n').filter((line) => line.trim() !== '') : [],
  explanation: draft.explanation,
  category: draft.category,
});

/** One right answer at a time where only one can be. */
export const ticked = (draft: Draft, key: string, right: boolean): Draft => ({
  ...draft,
  options: draft.options.map((option) => {
    if (option.key === key) {
      return { ...option, right };
    }
    return draft.kind === 'single' && right ? { ...option, right: false } : option;
  }),
});

export type DraftErrors = Partial<Record<'text' | 'options' | 'accepted' | 'other', string>>;

/** What has to be put right before it can be saved. Empty when nothing has. */
export function errorsOf(draft: Draft): DraftErrors {
  const result = AddQuestionBody.safeParse(bodyOf(draft));
  if (result.success) {
    return {};
  }
  const places = new Set(result.error.issues.map(({ path }) => path[0]));
  const answers = draft.kind === 'true_false' ? ERRORS.truth : ERRORS.options;
  return {
    ...(places.has('text') ? { text: ERRORS.text } : {}),
    ...(places.has('options') ? { options: answers } : {}),
    ...(places.has('accepted') ? { accepted: ERRORS.accepted } : {}),
  };
}
