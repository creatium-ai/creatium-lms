import { randomUUID } from 'node:crypto';
import {
  AddQuestionBody,
  MAX_SET_QUESTIONS,
  type QuestionSetContent,
  QuestionSetInput,
} from '@open-lms/contracts';
import { type QuestionInFile, type QuestionSet } from '@open-lms/db';
import { z } from 'zod';

const Settings = z.strictObject({
  passPercent: QuestionSetInput.shape.passPercent.unwrap(),
  tries: QuestionSetInput.shape.tries.unwrap(),
  showAnswers: z.boolean(),
});

/**
 * A lesson of questions. Those it chose are in it, as an author writes them. Of a category only the
 * name goes along, and the new LMS asks what it has under that name.
 */
export const QuestionsInFile = Settings.extend({
  kind: z.literal('questions'),
  questions: z.array(AddQuestionBody).max(MAX_SET_QUESTIONS),
  category: QuestionSetInput.shape.category.unwrap(),
  count: QuestionSetInput.shape.count.unwrap(),
}).refine(
  ({ questions, category, count }) =>
    questions.length > 0
      ? category === null && count === null
      : category !== null && count !== null,
  'It has questions, or a category and how many of it',
);
type QuestionsInFile = z.infer<typeof QuestionsInFile>;

export type QuestionsById = ReadonlyMap<string, QuestionInFile>;

/** Its id stays here, and so do those of its options. */
const withoutIds = ({ id: _id, options, ...question }: QuestionInFile) => ({
  ...question,
  options: options.map(({ text, right }) => ({ text, right })),
});

export function describeQuestions(
  { questionIds, category, count, passPercent, tries, showAnswers }: QuestionSet,
  questions: QuestionsById,
): QuestionsInFile {
  return {
    kind: 'questions',
    questions: questionIds.flatMap((id) => {
      const question = questions.get(id);
      return question ? [withoutIds(question)] : [];
    }),
    ...{ category, count, passPercent, tries, showAnswers },
  };
}

/** The questions of a new course. One that two lessons ask becomes one in the bank. */
export class NewQuestions {
  private readonly byWords = new Map<string, QuestionInFile>();

  get made(): QuestionInFile[] {
    return [...this.byWords.values()];
  }

  toSet({ questions, ...set }: QuestionsInFile): QuestionSetContent {
    const ids = new Set(questions.map((question) => this.idOf(question)));
    return { ...set, questionIds: [...ids] };
  }

  private idOf({ key: _key, options, ...question }: QuestionsInFile['questions'][number]): string {
    const words = JSON.stringify({ question, options });
    const made = this.byWords.get(words) ?? {
      ...question,
      explanation: question.explanation || null,
      category: question.category || null,
      id: randomUUID(),
      options: options.map(({ text, right }) => ({ id: randomUUID(), text, right })),
    };
    this.byWords.set(words, made);
    return made.id;
  }
}
