import { useEffect, useState } from 'react';
import { PAGE_CALLS, VERSION_CALLS } from '../pages-client';
import type { HistoryPage } from './useHistory';
import { distinguish, type Version } from './version-date';

async function listVersions({ id, savedPageId }: HistoryPage) {
  const pages = savedPageId ? [id, savedPageId] : [id];
  const lists = await Promise.all(
    pages.map(async (pageId) => {
      const answer = await VERSION_CALLS.list(pageId);
      return answer.ok ? answer.data.versions.map((row) => ({ ...row, pageId })) : null;
    }),
  );
  if (lists.includes(null)) {
    return 'failed' as const;
  }
  const versions = lists
    .flatMap((list) => list ?? [])
    .sort((a, b) => Date.parse(b.writtenAt) - Date.parse(a.writtenAt));
  return distinguish(versions);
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

function useLoad<T>(page: HistoryPage, read: (page: HistoryPage) => Promise<T>) {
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
  const [versions, retry] = useLoad(page, listVersions);
  const [saved, retrySaved] = useLoad(page, savedVersion);
  return { versions, retry, saved, retrySaved };
}
