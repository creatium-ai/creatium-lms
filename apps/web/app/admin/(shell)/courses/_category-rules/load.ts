import 'server-only';
import type { CategoryRule } from '@open-lms/contracts';
import { fetchCategoryRules } from '../../../../_api/category-rules';
import { problemOf, type ListProblem } from '../../../_list/problem';
import { toCategoryRow, type CategoryRow } from './model';

export type CategoryRulesView =
  { kind: 'rules'; rows: CategoryRow[]; more: boolean } | { kind: 'problem'; problem: ListProblem };

const PAGE_SIZE = '100';
/** Far more than a company has. It only stops an endless loop. */
const MAX_PAGES = 50;

/** The rules of every category, newest first, or the reason they cannot be shown. */
export async function loadCategoryRules(): Promise<CategoryRulesView> {
  const rules: CategoryRule[] = [];
  let cursor: string | null = null;
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const query = new URLSearchParams({ limit: PAGE_SIZE, ...(cursor && { cursor }) });
    const answer = await fetchCategoryRules(query.toString());
    if (!answer.ok) {
      return { kind: 'problem', problem: problemOf(answer) };
    }
    rules.push(...answer.data.items);
    cursor = answer.data.nextCursor;
    if (cursor === null) {
      break;
    }
  }
  return { kind: 'rules', rows: rules.map(toCategoryRow).reverse(), more: cursor !== null };
}
