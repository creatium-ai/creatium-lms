'use client';

import { useRef, useState } from 'react';
import type { Renamed, Written } from '../_write/useWriting';
import { Keeper, type OpenPage } from './keeper';
import type { LibraryCard } from './load';

const NEW_PAGE: OpenPage = { id: null, title: '', pageId: null };

/** What the keeper has to tell of changes by somebody else. */
function useTold() {
  const [meanwhile, onMoved] = useState<string | null>(null);
  const [renamed, onRenamed] = useState<Renamed | null>(null);
  return { meanwhile, renamed, told: { onMoved, onRenamed } };
}

/** Writing a page of the library. The item is there from the first words on. */
export function useLibraryPage(onAdded: (title: string) => void, onChanged: () => void) {
  const [open, setOpen] = useState<OpenPage | null>(null);
  const { meanwhile, renamed, told } = useTold();
  const keeper = useRef(new Keeper(NEW_PAGE, told));
  const start = (page: OpenPage) => {
    keeper.current = new Keeper(page, told);
    told.onMoved(null);
    told.onRenamed(null);
    setOpen(page);
  };
  const written = (next: Written) => {
    keeper.current.write(next);
    setOpen((now) => now && { ...now, ...next });
  };
  const close = async (): Promise<boolean> => {
    const { current } = keeper;
    const isKept = await current.finish();
    if (isKept) {
      setOpen(null);
      if (open?.id === null && current.title !== '') {
        onAdded(current.title);
      } else {
        onChanged();
      }
    }
    return isKept;
  };
  return {
    open,
    renamed: renamed ?? undefined,
    /** What somebody else changed, which is said while the page stays open. */
    meanwhile,
    written,
    close,
    leave: () => setOpen(null),
    write: () => start(NEW_PAGE),
    goOn: ({ id, title, pageId }: LibraryCard) => start({ id, title, pageId: pageId ?? null }),
  };
}
