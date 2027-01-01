import { type AnswerShown, type GivenAnswer, sameAnswer } from '@open-lms/contracts';
import { type Judge } from '@open-lms/db';

type Asked = Parameters<Judge>[0];
type Given = ReturnType<Judge>;

const sameSet = (one: readonly string[], other: readonly string[]): boolean =>
  one.length === other.length && one.every((each) => other.includes(each));

const rightIdsOf = ({ options }: Asked): string[] =>
  options.filter((option) => option.right).map(({ id }) => id);

/** Several right answers count only all together. */
function chosen(asked: Asked, sent: readonly string[]): Given {
  const options = asked.options.filter(({ id }) => sent.includes(id));
  const isOne = asked.kind !== 'multiple';
  if (options.length !== sent.length || (isOne && sent.length !== 1)) {
    return undefined;
  }
  const optionIds = options.map(({ id }) => id);
  const words = options.map(({ text }) => text);
  return { optionIds, words, right: sameSet(optionIds, rightIdsOf(asked)) };
}

const typed = ({ kind, accepted }: Asked, text: string): Given =>
  kind === 'text'
    ? { optionIds: [], words: [text], right: accepted.map(sameAnswer).includes(sameAnswer(text)) }
    : undefined;

/** Whether an answer is right. Undefined when it is no answer to this question. */
export const judgeOf =
  (answer: GivenAnswer): Judge =>
  (asked) =>
    'text' in answer ? typed(asked, answer.text) : chosen(asked, answer.optionIds);

/** What someone is shown of a question they answered. */
export const toShown = (asked: Asked, right: boolean): AnswerShown => ({
  right,
  rightOptionIds: rightIdsOf(asked),
  accepted: asked.accepted,
  explanation: asked.explanation,
});
