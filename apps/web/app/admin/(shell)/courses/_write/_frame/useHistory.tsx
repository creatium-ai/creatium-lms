'use client';

import type { LessonPage, PageDoc } from '@open-lms/contracts';
import type { Editor } from '@tiptap/core';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { placed } from '../packing';
import { PAGE_CALLS, VERSION_CALLS } from '../pages-client';
import type { Saver } from '../saver';
import type { WritingScreenProps } from '../WritingScreen';
import { History } from './History';
import { restoredMessage, type Version } from './version-date';

export type HistoryPage = LessonPage & { isCopy: boolean; savedPageId?: string | null };
type Open = { page: HistoryPage; height: number };
type Result = 'changed' | 'failed' | 'copy' | LessonPage;

/** The answer may have been lost after the restore was kept. The page itself knows. */
async function afterDoubt(
  page: LessonPage,
  doc: PageDoc,
  failure: { code: string; passes: boolean },
  saver: Saver,
) {
  const read = await PAGE_CALLS.read(page.id);
  if (!read.ok && failure.passes) {
    saver.rememberUnanswered(doc);
  }
  if (!read.ok || read.data.revision === page.revision) {
    return failure.code === 'page_changed' ? 'changed' : 'failed';
  }
  const isRestored =
    read.data.revision === page.revision + 1 &&
    JSON.stringify(read.data.doc) === JSON.stringify(doc);
  return isRestored ? read.data : 'changed';
}

async function restore(
  page: HistoryPage,
  version: Version,
  doc: PageDoc,
  saver: Saver,
): Promise<Result> {
  // A library page may accept a write, but that would change the original.
  if (page.isCopy) {
    return 'copy';
  }
  const saved = await VERSION_CALLS.restore(page, version.id);
  if (!saved.ok) {
    if (saved.code === 'conflict') {
      return 'copy';
    }
    return afterDoubt(page, doc, saved, saver);
  }
  const read = await PAGE_CALLS.read(saved.data.id);
  // The write was confirmed. A lost read must not cause a second restore.
  if (!read.ok) {
    return { ...saved.data, doc };
  }
  return read.data.revision === saved.data.revision ? read.data : 'changed';
}

function useReturnFocus(open: Open | null) {
  const header = useRef<HTMLElement>(null);
  const back = useRef(false);
  useLayoutEffect(() => {
    if (open) {
      back.current = true;
    } else if (back.current) {
      back.current = false;
      const compact = window.matchMedia?.('(max-width: 799.95px)').matches;
      const trigger = compact ? 'button[data-compact]' : 'button:first-child';
      header.current?.querySelector<HTMLButtonElement>(`nav > ${trigger}`)?.focus();
    }
  }, [open]);
  return header;
}

function useRestoredNote({ writing }: WritingScreenProps, editor: Editor | null) {
  const [note, setNote] = useState<string | null>(null);
  useEffect(() => {
    const clear = () => setNote(null);
    editor?.on('update', clear);
    return () => {
      editor?.off('update', clear);
    };
  }, [editor]);
  useEffect(() => {
    if (note && writing.state !== 'waiting') {
      const timer = window.setTimeout(() => setNote(null), 5000);
      return () => window.clearTimeout(timer);
    }
  }, [note, writing.state]);
  return { note: writing.state === 'waiting' ? null : note, setNote };
}

function useOpenHistory(props: WritingScreenProps, editor: Editor | null) {
  const { writing } = props;
  const [open, setOpen] = useState<Open | null>(null);
  const header = useReturnFocus(open);
  const { note, setNote } = useRestoredNote(props, editor);
  const close = () => setOpen(null);
  const show = async () => {
    if (await writing.keep(false)) {
      const page = writing.history.current();
      if (page) {
        setNote(null);
        setOpen({ page, height: header.current?.offsetHeight ?? 0 });
      }
    }
  };
  return { open, header, note, setNote, close, show };
}

export function useHistory(props: WritingScreenProps, editor: Editor | null) {
  const { writing, packing, onReread } = props;
  const { open, header, note, setNote, close, show } = useOpenHistory(props, editor);
  const apply = async (version: Version, doc: PageDoc) => {
    if (!open || !editor) {
      return 'failed' as const;
    }
    const result = await restore(open.page, version, doc, writing.saver);
    if (result === 'changed' || result === 'failed') {
      return result;
    }
    const next = placed(result === 'copy' ? doc : result.doc, packing?.has === true);
    if (result === 'copy') {
      writing.history.startCopy(open.page);
    } else {
      writing.history.restored({ ...result, doc: next });
    }
    const part = writing.load(next, result === 'copy');
    editor.commands.setContent(part.content.length ? part : '', { emitUpdate: false });
    setNote(restoredMessage(version));
    close();
    return null;
  };
  const screen =
    open &&
    ((zoom: number) => (
      <History
        {...open}
        zoom={zoom}
        title={writing.title}
        onClose={close}
        onRestore={apply}
        onReread={onReread}
      />
    ));
  return { header, screen, show: writing.history.hasPage ? () => void show() : null, note };
}
