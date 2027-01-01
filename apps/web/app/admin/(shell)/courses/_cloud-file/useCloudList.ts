'use client';

import type { CloudFileEntry } from '@open-lms/contracts';
import { useEffect, useRef, useState } from 'react';
import { refusalText } from '../_lesson-file/refusals';
import type { CloudApi } from './cloud-api';

type Folder = Pick<CloudFileEntry, 'id' | 'name'>;

interface Shown {
  items: CloudFileEntry[];
  next: string | null;
  isLoading: boolean;
  problem: string | null;
}
const LOADING: Shown = { items: [], next: null, isLoading: true, problem: null };

/** The folders and files of a drive, one folder at a time. */
export function useCloudList(api: CloudApi, ticket: string) {
  const [path, setPath] = useState<Folder[]>([]);
  const [shown, setShown] = useState(LOADING);
  const asked = useRef(0);
  const folderId = path.at(-1)?.id;

  const load = async (before: CloudFileEntry[], next: string | null) => {
    // An answer for a folder that was left meanwhile is dropped.
    const mine = ++asked.current;
    setShown({ items: before, next, isLoading: true, problem: null });
    const answer = await api.listFiles({ ticket, folderId, ...(next === null ? {} : { next }) });
    if (mine !== asked.current) {
      return;
    }
    setShown(
      answer.ok
        ? {
            items: [...before, ...answer.data.items],
            next: answer.data.next,
            isLoading: false,
            problem: null,
          }
        : { items: before, next, isLoading: false, problem: refusalText(answer) },
    );
  };
  useEffect(() => {
    void load([], null);
    return () => {
      asked.current += 1;
    };
  }, [folderId]);

  return {
    ...shown,
    folder: path.at(-1)?.name ?? null,
    enter: (folder: Folder) => setPath([...path, folder]),
    back: () => setPath(path.slice(0, -1)),
    /** The next part, or the same one again after it failed. */
    more: () => void load(shown.items, shown.next),
  };
}
