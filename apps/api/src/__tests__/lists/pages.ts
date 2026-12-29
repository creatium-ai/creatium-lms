import { type Response } from 'supertest';
import { type Actor } from '../world.js';
import { type ListedCompany } from './company.js';
import { type List } from './table.js';

export interface Page {
  ids: string[];
  next: string | null;
  total?: number;
}

/** The ids of what a list is of. None for one of the whole company. */
export const partsOf = (company: ListedCompany, { of }: List): string[] =>
  [of?.(company) ?? []].flat();

function addressOf(company: ListedCompany, list: List): string {
  const ids = partsOf(company, list);
  return list.route.replace(/:\w+/g, () => ids.shift() ?? '');
}

export async function answerOf(company: ListedCompany, list: List, asked: object, as?: Actor) {
  const query = new URLSearchParams();
  for (const [name, value] of Object.entries({ ...list.query?.(company), ...asked })) {
    if (value !== null && value !== undefined) {
      query.set(name === 'cursor' ? (list.cursor ?? name) : name, String(value));
    }
  }
  const caller = as ?? company[list.who];
  return caller.call('get', `${addressOf(company, list)}?${query}`);
}

/** The rows of an answer. One that is a refusal has none. */
export const rowsOf = ({ key = 'id', rows = 'items' }: List, { body }: Response): string[] =>
  ((body as Record<string, Record<string, string>[]>)[rows] ?? []).map((item) => item[key]);

export async function pageOf(company: ListedCompany, list: List, asked: object): Promise<Page> {
  const res = await answerOf(company, list, asked);
  if (res.status !== 200) {
    throw new Error(`${list.route} answered ${res.status}: ${JSON.stringify(res.body)}`);
  }
  const { nextCursor, nextTargetCursor, total } = res.body as {
    nextCursor: string | null;
    nextTargetCursor: string | null;
    total?: number;
  };
  const next = list.cursor === 'targetCursor' ? nextTargetCursor : nextCursor;
  return { ids: rowsOf(list, res), next, total };
}

export function cursorGuard({ route }: List) {
  const seen = new Set<string>();
  return (cursor: string | null) => {
    if (cursor === null) {
      return;
    }
    if (seen.has(cursor)) {
      throw new Error(`${route} gave the cursor "${cursor}" a second time`);
    }
    seen.add(cursor);
  };
}

/** Every row from a cursor on, a page at a time. */
export async function restOf(
  company: ListedCompany,
  list: List,
  asked: object,
  from: string | null = null,
): Promise<string[]> {
  const ids: string[] = [];
  const check = cursorGuard(list);
  let cursor = from;
  do {
    check(cursor);
    const page = await pageOf(company, list, { ...asked, cursor });
    ids.push(...page.ids);
    cursor = page.next;
  } while (cursor !== null);
  return ids;
}
