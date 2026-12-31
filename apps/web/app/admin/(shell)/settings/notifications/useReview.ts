import type { AdminNotification } from '@open-lms/contracts';
import { useState, useTransition } from 'react';
import type { PageLoad } from '../../../_list/load-page';
import type { SearchState } from '../../../_list/search-state';
import { listAction } from './actions';

export type View = PageLoad<SearchState, AdminNotification>;

// Reads the list again without a full refresh, so a message being written is kept.
export function useReview(source: View) {
  const [refreshing, start] = useTransition();
  const [latest, setLatest] = useState<{ source: View; after: string | null; page: View | null }>();
  const current = latest?.source === source ? latest : undefined;
  function reload(after = current ? current.after : source.state.after) {
    start(async () => {
      const data = await listAction(after ?? undefined).catch(() => null);
      const page: View | null = data && {
        kind: 'rows',
        state: { after, q: null },
        rows: data.items,
        next: data.nextCursor,
        recovered: after !== source.state.after,
      };
      setLatest({ source, after, page });
    });
  }
  return { view: current?.page ?? source, failed: current?.page === null, refreshing, reload };
}
