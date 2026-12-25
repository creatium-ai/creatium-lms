import type { RemotePage, RemotePageRequest } from '@open-lms/maker-ui';
import { useRef } from 'react';
import { findHandGroupsAction } from '../groups/_actions/actions';

/** The picker asks for numbered pages and the API gives cursors, so each one is remembered. */
export function useGroupPages(): (request: RemotePageRequest) => Promise<RemotePage> {
  const starts = useRef(new Map<string, string>());
  return async ({ query, page }) => {
    const after = page > 1 ? (starts.current.get(`${page}:${query}`) ?? null) : null;
    const answer = await findHandGroupsAction(query, after);
    if (answer.kind === 'failed') {
      throw new Error('search failed');
    }
    if (answer.next !== null) {
      starts.current.set(`${page + 1}:${query}`, answer.next);
    }
    const options = answer.items.map(({ id, name }) => ({ value: id, label: name }));
    return { options, hasMore: answer.next !== null };
  };
}
