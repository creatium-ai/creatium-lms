import 'server-only';
import type { Question } from '@open-lms/contracts';
import { fetchQuestions } from '../../../../_api/questions';
import { loadPage, type PageLoad } from '../../../_list/load-page';
import { questionsApiQuery, type QuestionState } from './question-state';

export type QuestionsView = PageLoad<QuestionState, Question> & {
  /** The categories in use, to filter by and to choose from. */
  categories: readonly string[];
};

/** The questions for the state in the address, or the reason there are none. */
export async function loadQuestions(state: QuestionState): Promise<QuestionsView> {
  let categories: readonly string[] = [];
  const view = await loadPage(state, async (asked) => {
    const answer = await fetchQuestions(questionsApiQuery(asked));
    if (answer.ok) {
      categories = answer.data.categories;
    }
    return answer;
  });
  return { ...view, categories };
}
