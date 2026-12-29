'use client';

import { useRef, useState } from 'react';
import { useFocusKept } from '../../../_ui/useFocusKept';
import type { Renamed, Written } from '../_write/useWriting';
import { Keeper, type OpenPage } from './keeper';
import { libraryList } from './library-list';
import type { LibraryCard } from './load';

const NEW_PAGE: OpenPage = { id: null, title: '', pageId: null };

/** What the keeper has to tell of changes by somebody else. */
function useTold() {
  const [meanwhile, onMoved] = useState<string | null>(null);
  const [renamed, onRenamed] = useState<Renamed | null>(null);
  const reset = () => {
    onMoved(null);
    onRenamed(null);
  };
  return { meanwhile, renamed, told: { onMoved, onRenamed }, reset };
}

export interface LibraryPageOptions {
  /** What the list of the library shows now. Left out where there is no such list. */
  shown?: unknown;
  onAdded: (title: string) => void;
  /** A page was written on, and nothing was added. */
  onChanged: () => void;
}

function reportSaved({ onAdded, onChanged }: LibraryPageOptions, isNew: boolean, title: string) {
  if (isNew && title !== '') {
    onAdded(title);
  } else {
    onChanged();
  }
}

/** Writing a page of the library. The item is there from the first words on. */
export function useLibraryPage(options: LibraryPageOptions) {
  const { shown } = options;
  const [open, setOpen] = useState<OpenPage | null>(null);
  const cardMayLeave = useFocusKept({ shown, asking: open !== null, list: libraryList });
  const { meanwhile, renamed, told, reset } = useTold();
  const keeper = useRef(new Keeper(NEW_PAGE, told));
  const start = (page: OpenPage) => {
    keeper.current = new Keeper(page, told);
    reset();
    setOpen(page);
  };
  const written = (next: Written) => {
    keeper.current.write(next);
    setOpen((now) => now && { ...now, ...next });
  };
  /** Left without the last words, an earlier save can still take the card out of the list. */
  const leave = () => {
    cardMayLeave();
    setOpen(null);
  };
  const close = async (): Promise<boolean> => {
    const { current } = keeper;
    if (!(await current.finish())) {
      return false;
    }
    leave();
    reportSaved(options, open?.id === null, current.title);
    return true;
  };
  return {
    open,
    renamed: renamed ?? undefined,
    /** What somebody else changed, which is said while the page stays open. */
    meanwhile,
    written,
    close,
    leave,
    write: () => start(NEW_PAGE),
    goOn: ({ id, title, pageId }: LibraryCard) => start({ id, title, pageId: pageId ?? null }),
  };
}
