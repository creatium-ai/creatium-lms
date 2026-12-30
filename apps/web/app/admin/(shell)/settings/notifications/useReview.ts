import type { AdminNotification } from '@open-lms/contracts';
import { useState, useTransition } from 'react';
import type { PageLoad } from '../../../_list/load-page';
import type { SearchState } from '../../../_list/search-state';
import { listAction } from './actions';

export type View = PageLoad<SearchState, AdminNotification>;

// Reads the list again without a full refresh, so a message being written is kept.
export function useReview(source: View) {
  const [refreshing, start] = useTransition();
  const [latest, setLatest] = useState<{ source: View; page: View | null }>();
  function reload() {
    start(async () => {
      const data = await listAction().catch(() => null);
      const page: View | null = data && {
        kind: 'rows',
        state: { after: null, q: null },
        rows: data.items,
        next: data.nextCursor,
        recovered: source.state.after !== null,
      };
      setLatest({ source, page });
    });
  }
  // Paging or canceling supplies a new server view that takes precedence over this read.
  const page = latest?.source === source ? latest.page : source;
  return { view: page ?? source, failed: !page, refreshing, reload };
}
