import { useEffect, useState } from 'react';
import { itemAt } from './changes';
import { hasPage, type Draft, type DraftItem, type DraftModule } from './draft';
import type { Editor } from './useEditor';
import { inPlaceOf, type PackageHost } from './usePackageItem';

interface WritingEnd {
  draft: Draft;
  stored: Draft;
  editor: Editor;
  packages: PackageHost;
  module: DraftModule;
  itemKey: string;
}

/**
 * Saves a course that no learner sees, as its new page is found by nobody once the tab is closed.
 * What goes wrong is said on the page of the course, which still has the change.
 */
async function saveWith(end: WritingEnd, item: DraftItem): Promise<void> {
  const { draft, editor, packages, module, itemKey } = end;
  const ready = await packages.ready();
  if (!ready.ok) {
    editor.stopUnsaved();
    ready.tell();
    return;
  }
  if (!ready.saved) {
    editor.stopWriting(itemKey, module.key, item.title);
    return;
  }
  const { saved } = ready;
  packages.take(saved);
  // The save gave a new lesson an id, which is its key from here on.
  editor.stopWriting(inPlaceOf(draft, item).idIn(saved) ?? itemKey, module.key, item.title);
}

/** What "Done" does. It waits for the last words to be in the draft before it saves that. */
export function useWritingEnd(end: WritingEnd): () => Promise<boolean> {
  const { draft, stored, editor, packages, module, itemKey } = end;
  const [over, setOver] = useState<{ tell: () => void } | null>(null);
  useEffect(() => {
    if (over === null) {
      return;
    }
    const item = itemAt(draft, itemKey);
    if (item && packages.isDraft && !hasPage(itemAt(stored, itemKey), item)) {
      void saveWith(end, item).finally(over.tell);
      return;
    }
    editor.stopWriting(itemKey, module.key, item?.title);
    over.tell();
    // Once for each press, with what is there by then.
  }, [over]);
  return () => new Promise((resolve) => setOver({ tell: () => resolve(true) }));
}
