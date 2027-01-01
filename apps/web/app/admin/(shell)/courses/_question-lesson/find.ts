import 'server-only';
import { QuestionListQuery } from '@open-lms/contracts';
import { fetchQuestions } from '../../../../_api/questions';
import { failureOf, type Failure } from '../_actions/outcome';

/** A question of the bank as a lesson needs it: enough to know it by. */
export interface QuestionPick {
  id: string;
  text: string;
}

export type QuestionsFound =
  | {
      kind: 'found';
      items: QuestionPick[];
      /** How many fit, over all pages. */
      total: number;
      categories: string[];
    }
  | Failure;

const Asked = QuestionListQuery.pick({ search: true, category: true, ids: true });
const FIRST_FEW = '20';
const ALL_CHOSEN = '50';

/** The newest questions that fit, or those of the ids. Called from the browser, so it is checked. */
export async function findQuestions(input: unknown): Promise<QuestionsFound> {
  const asked = Asked.safeParse(input);
  if (!asked.success) {
    return { kind: 'failed', requestId: null };
  }
  const { search, category, ids } = asked.data;
  const query = new URLSearchParams({
    ...(search ? { search } : {}),
    ...(category ? { category } : {}),
    ...(ids ? { ids: ids.join(',') } : {}),
    limit: ids ? ALL_CHOSEN : FIRST_FEW,
  });
  const answer = await fetchQuestions(query.toString());
  if (!answer.ok) {
    return failureOf(answer);
  }
  const { items, total, categories } = answer.data;
  return { kind: 'found', items: items.map(({ id, text }) => ({ id, text })), total, categories };
}
