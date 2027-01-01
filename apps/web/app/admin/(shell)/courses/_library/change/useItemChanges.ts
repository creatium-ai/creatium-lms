'use client';

import { useRef, useState } from 'react';
import { useFreshAfterLeaving } from '../../../../../_ui/useFreshAfterLeaving';
import { useFocusKept } from '../../../../_ui/useFocusKept';
import type { SectionMessage } from '../../_course/section-parts';
import { libraryList } from '../library-list';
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

/** What is open for an item. Once it is done its card may leave the list. */
function useAsked(view: LibraryView, say: (said: SectionMessage) => void) {
  const [asked, setAsked] = useState<Asked | null>(null);
  const cardMayLeave = useFocusKept({ shown: view, asking: asked !== null, list: libraryList });
  const finish = (said: SectionMessage): void => {
    if (said.ok) {
      cardMayLeave();
    }
    setAsked(without(asked));
    say(said);
  };
  return { asked, setAsked, finish };
}

function saidOf(result: ArchiveItemResult, title: string, archived: boolean): SectionMessage {
  if (result.kind !== 'done') {
    return { ok: false, text: notArchived(result) };
  }
  return { ok: true, text: (archived ? archivedText : restoredText)(title) };
}

/** Archives or restores one item at a time. `onEnd` hears how it went. */
function useArchiving(onEnd: (said: SectionMessage) => void) {
  const [pending, setPending] = useState<{ archived: boolean; title: string } | null>(null);
  const sending = useRef(false);
  const leaveStale = useFreshAfterLeaving();
  const setArchived = async (item: LibraryCard, archived: boolean): Promise<void> => {
    if (sending.current) {
      return;
    }
    sending.current = true;
    setPending({ archived, title: item.title });
    const result = await archiveItemAction(item.id, archived).catch(() => UNREACHABLE);
    sending.current = false;
    setPending(null);
    onEnd(saidOf(result, item.title, archived));
    if (result.kind === 'unreachable') {
      leaveStale();
    }
  };
  const restoring = pending?.archived === false ? pending.title : null;
  return { busy: pending !== null, restoring, setArchived };
}

/** What was asked from the menu of an item, doing it once, and what is said of it. */
export function useItemChanges(view: LibraryView, say: (said: SectionMessage | null) => void) {
  const { asked, setAsked, finish } = useAsked(view, say);
  const { busy, restoring, setArchived } = useArchiving(finish);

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
    restoring,
    ask,
    close: () => setAsked(null),
    archive: (item: LibraryCard) => setArchived(item, true),
    saved: (title: string) => finish({ ok: true, text: savedText(title) }),
  };
}

export type ItemChanges = ReturnType<typeof useItemChanges>;
