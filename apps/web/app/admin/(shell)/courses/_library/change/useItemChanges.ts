'use client';

import { useEffect, useRef, useState } from 'react';
import { useFreshAfterLeaving } from '../../../../../_ui/useFreshAfterLeaving';
import { isFocusLost } from '../../../../_ui/focus-lost';
import type { SectionMessage } from '../../_course/section-parts';
import { LIBRARY_LIST_ID } from '../library-state';
import type { LibraryCard, LibraryView } from '../load';
import { archiveItemAction } from './actions';
import { archivedText, notArchived, restoredText, savedText } from './change-copy';
import type { ArchiveItemResult } from './change-item';
import type { AskItem } from './ItemMenu';

const UNREACHABLE = { kind: 'unreachable' } as const;

interface Asked {
  kind: 'edit' | 'replace' | 'archive';
  item: LibraryCard;
}

/** An answer can come late, so it closes its own dialog and not one that was opened since. */
const without =
  (own: Asked | null) =>
  (now: Asked | null): Asked | null =>
    now === own ? null : now;

/** An archived or restored card leaves the list, and focus with it. Focus then moves to the list. */
function useFocusKept(view: LibraryView, asked: Asked | null) {
  const left = useRef(false);
  useEffect(() => {
    if (left.current && asked === null && isFocusLost()) {
      left.current = false;
      document.getElementById(LIBRARY_LIST_ID)?.focus({ preventScroll: true });
    }
  }, [view, asked]);
  return left;
}

function saidOf(result: ArchiveItemResult, title: string, archived: boolean): SectionMessage {
  if (result.kind !== 'done') {
    return { ok: false, text: notArchived(result) };
  }
  return { ok: true, text: (archived ? archivedText : restoredText)(title) };
}

type Say = (said: SectionMessage | null) => void;

/** Archives or restores one item at a time. `onEnd` hears whether it was done. */
function useArchiving(say: Say, onEnd: (isDone: boolean) => void) {
  const [busy, setBusy] = useState(false);
  const sending = useRef(false);
  const leaveStale = useFreshAfterLeaving();
  const setArchived = async (item: LibraryCard, archived: boolean): Promise<void> => {
    if (sending.current) {
      return;
    }
    sending.current = true;
    setBusy(true);
    const result = await archiveItemAction(item.id, archived).catch(() => UNREACHABLE);
    sending.current = false;
    setBusy(false);
    onEnd(result.kind === 'done');
    say(saidOf(result, item.title, archived));
    if (result.kind === 'unreachable') {
      leaveStale();
    }
  };
  return { busy, setArchived };
}

/** What was asked from the menu of an item, doing it once, and what is said of it. */
export function useItemChanges(view: LibraryView, say: Say) {
  const [asked, setAsked] = useState<Asked | null>(null);
  const left = useFocusKept(view, asked);
  const { busy, setArchived } = useArchiving(say, (isDone) => {
    left.current = isDone;
    setAsked(without(asked));
  });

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
    saved: (title: string) => {
      setAsked(without(asked));
      say({ ok: true, text: savedText(title) });
    },
  };
}

export type ItemChanges = ReturnType<typeof useItemChanges>;
