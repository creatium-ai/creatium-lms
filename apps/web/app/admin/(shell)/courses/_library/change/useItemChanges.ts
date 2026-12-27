'use client';

import { useRef, useState } from 'react';
import { useFocusKept } from '../../../../_ui/useFocusKept';
import type { SectionMessage } from '../../_course/section-parts';
import { LIBRARY_LIST_ID } from '../library-state';
import type { LibraryCard, LibraryView } from '../load';
import { archiveItemAction } from './actions';
import { archivedText, notArchived, restoredText, savedText } from './change-copy';
import type { AskItem } from './ItemMenu';

const UNREACHABLE = { kind: 'unreachable' } as const;

interface Asked {
  kind: 'edit' | 'archive';
  item: LibraryCard;
}

const libraryList = () => document.getElementById(LIBRARY_LIST_ID);

/** What is open for an item. Once it is done its card may leave the list. */
function useAsked(view: LibraryView, say: (said: SectionMessage) => void) {
  const [asked, setAsked] = useState<Asked | null>(null);
  const cardMayLeave = useFocusKept({ shown: view, asking: asked !== null, list: libraryList });
  const finish = (said: SectionMessage): void => {
    if (said.ok) {
      cardMayLeave();
    }
    setAsked(null);
    say(said);
  };
  return { asked, setAsked, finish };
}

/** What was asked from the menu of an item, doing it once, and what is said of it. */
export function useItemChanges(view: LibraryView, say: (said: SectionMessage | null) => void) {
  const { asked, setAsked, finish } = useAsked(view, say);
  const [busy, setBusy] = useState(false);
  const sending = useRef(false);

  const setArchived = async (item: LibraryCard, archived: boolean): Promise<void> => {
    if (sending.current) {
      return;
    }
    sending.current = true;
    setBusy(true);
    const result = await archiveItemAction(item.id, archived).catch(() => UNREACHABLE);
    const ok = result.kind === 'done';
    const doneText = archived ? archivedText : restoredText;
    sending.current = false;
    setBusy(false);
    finish({ ok, text: ok ? doneText(item.title) : notArchived(result) });
  };

  const ask: AskItem = (kind, item) => {
    say(null);
    if (kind === 'restore') {
      void setArchived(item, false);
    } else {
      setAsked({ kind, item });
    }
  };

  return {
    asked,
    busy,
    ask,
    close: () => setAsked(null),
    archive: (item: LibraryCard) => setArchived(item, true),
    saved: (title: string) => finish({ ok: true, text: savedText(title) }),
  };
}

export type ItemChanges = ReturnType<typeof useItemChanges>;
