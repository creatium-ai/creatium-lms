import type { JobDetail } from '@open-lms/contracts';
import type { ApiResult } from '../../../../_api/admin-call';
import { jobPage } from '../_actions/jobs';

type Row = { id: string } | { skillId: string };
type List = 'people' | 'targets' | 'skills';
export type Loaded<P> = { page: P; pages: number };

interface Page {
  nextCursor: string | null;
  nextTargetCursor?: string | null;
  peopleCount?: number;
  title?: { id: string } | null;
}

function titleChanged(previous: Page | undefined, page: Page) {
  return previous && previous.title?.id !== page.title?.id;
}

function append<K extends List, P extends Page & Record<K, Row[]>>(
  key: K,
  previous: P | undefined,
  page: P,
) {
  const rows = [...(previous?.[key] ?? []), ...page[key]];
  const unique = new Map(rows.map((row) => ['id' in row ? row.id : row.skillId, row]));
  const count = page.peopleCount;
  const wrongCount =
    key === 'people' &&
    ((previous && previous.peopleCount !== count) || (!page.nextCursor && unique.size !== count));
  return {
    page: { ...page, [key]: [...unique.values()] },
    reload: wrongCount || unique.size !== rows.length,
  };
}

// Replay at most once, using only fresh cursors. A moving list can still repeat rows.
export async function loadPages<K extends List, P extends Page & Record<K, Row[]>>(
  key: K,
  read: (cursor?: string) => Promise<ApiResult<P>>,
  current?: Loaded<P>,
): Promise<ApiResult<Loaded<P>>> {
  const cursor = key === 'targets' ? 'nextTargetCursor' : 'nextCursor';
  const after = (page?: P) => read(page?.[cursor] ?? undefined);
  const { page: previous, pages } = current ?? { page: undefined, pages: 0 };
  const next = await after(previous);
  if (!next.ok) {
    return next;
  }
  const merged = append(key, previous, next.data);
  const newTitle = titleChanged(previous, next.data);
  if (!merged.reload && !newTitle) {
    return { ok: true, data: { page: merged.page, pages: pages + 1 } };
  }
  let page: P | undefined;
  let loaded = 0;
  do {
    const result = await after(page);
    if (!result.ok) {
      return result;
    }
    page = append(key, page, result.data).page;
    loaded++;
  } while (!newTitle && loaded <= pages && page[cursor]);
  return { ok: true, data: { page, pages: loaded } };
}

export function loadMembers(id: string, current?: Loaded<JobDetail>) {
  return loadPages('people', (cursor) => (cursor ? jobPage(id, { cursor }) : jobPage(id)), current);
}
