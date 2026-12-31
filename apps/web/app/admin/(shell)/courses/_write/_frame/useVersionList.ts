import { useEffect, useMemo, useState } from 'react';
import { PAGE_CALLS, VERSION_CALLS } from '../pages-client';
import type { HistoryPage } from './useHistory';
import { distinguish, type Version } from './version-date';

async function listVersions(pageId?: string | null) {
  if (!pageId) {
    return [];
  }
  const answer = await VERSION_CALLS.list(pageId);
  return answer.ok ? answer.data.versions.map((row) => ({ ...row, pageId })) : ('failed' as const);
}

async function savedVersion({ doc, savedPageId }: HistoryPage): Promise<Version | null | 'failed'> {
  if (!savedPageId) {
    return null;
  }
  const saved = await PAGE_CALLS.read(savedPageId);
  if (!saved.ok) {
    return 'failed';
  }
  return JSON.stringify(saved.data.doc) === JSON.stringify(doc)
    ? null
    : { id: 'saved', pageId: savedPageId, doc: saved.data.doc };
}

function useLoad<P, T>(page: P, read: (page: P) => Promise<T>) {
  const [value, setValue] = useState<T | 'loading'>('loading');
  useEffect(() => {
    if (value !== 'loading') {
      return;
    }
    let left = false;
    void read(page).then((answer) => {
      if (!left) {
        setValue(answer);
      }
    });
    return () => {
      left = true;
    };
  }, [page, read, value]);
  return [value, () => setValue('loading')] as const;
}

export function useVersionList(page: HistoryPage) {
  const [current, retryCurrent] = useLoad(page.id, listVersions);
  const [source, retrySource] = useLoad(page.sourcePageId, listVersions);
  const [saved, retrySaved] = useLoad(page, savedVersion);
  const versions = useMemo(() => {
    const rows = [current, source].flatMap((list) => (Array.isArray(list) ? list : []));
    rows.sort((a, b) => Date.parse(b.writtenAt) - Date.parse(a.writtenAt));
    return distinguish(rows.map((row) => ({ ...row })));
  }, [current, source]);
  const loading = [current, source, saved].includes('loading');
  const retry = () => {
    if (current === 'failed') {
      retryCurrent();
    }
    if (source === 'failed') {
      retrySource();
    }
  };
  const failed = current === 'failed' || source === 'failed';
  return { versions, loading, retry: failed ? retry : null, saved, retrySaved };
}
