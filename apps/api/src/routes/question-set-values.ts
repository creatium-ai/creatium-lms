import { type QuestionSetContent } from '@open-lms/contracts';
import { type QuestionSet } from '@open-lms/db';

/** The columns of a lesson of questions. Every setting is kept, so two alike are the same. */
export const toQuestionSetValues = ({ kind, questionIds, ...set }: QuestionSetContent) => ({
  kind,
  contentUrl: null,
  completionRule: 'on_result' as const,
  questionSet: {
    questionIds,
    category: set.category,
    count: set.count,
    passPercent: set.passPercent,
    tries: set.tries,
    showAnswers: set.showAnswers,
  },
});

export const toQuestionSet = (set?: QuestionSet | null): QuestionSetContent | null =>
  set ? { kind: 'questions', ...set } : null;
