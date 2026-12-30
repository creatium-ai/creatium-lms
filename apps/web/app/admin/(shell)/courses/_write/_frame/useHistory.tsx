'use client';

import type { LessonPage, PageDoc } from '@open-lms/contracts';
import type { Editor } from '@tiptap/core';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { placed } from '../packing';
import { PAGE_CALLS, VERSION_CALLS } from '../pages-client';
import type { WritingScreenProps } from '../WritingScreen';
import { History } from './History';
import { restoredMessage, type Version } from './version-date';

export type HistoryPage = LessonPage & {
  isCopy: boolean;
  sourcePageId?: string | null;
  savedPageId?: string | null;
};
type Open = { page: HistoryPage; height: number };
type Result = 'changed' | 'failed' | 'uncertain' | 'copy' | LessonPage;

/** The answer may have been lost after the restore was kept. The page itself knows. */
async function afterDoubt(
  page: LessonPage,
  doc: PageDoc,
  failure: { code: string; passes: boolean },
) {
  const read = await PAGE_CALLS.read(page.id);
  if (!read.ok && failure.passes) {
    return 'uncertain';
  }
  if (!read.ok || read.data.revision === page.revision) {
    return failure.code === 'page_changed' ? 'changed' : 'failed';
  }
  const isRestored =
    read.data.revision === page.revision + 1 &&
    JSON.stringify(read.data.doc) === JSON.stringify(doc);
  return isRestored ? read.data : 'changed';
}

async function restore(page: HistoryPage, version: Version, doc: PageDoc): Promise<Result> {
  // A library page may accept a write, but that would change the original.
  if (page.isCopy) {
    return 'copy';
  }
  const saved =
    version.pageId === page.id
      ? await VERSION_CALLS.restore(page, version.id)
      : await PAGE_CALLS.save(page, doc, true);
  if (!saved.ok) {
    if (saved.code === 'conflict') {
      return 'copy';
    }
    return afterDoubt(page, doc, saved);
  }
  const read = await PAGE_CALLS.read(saved.data.id);
  // The write was confirmed. A lost read must not cause a second restore.
  if (!read.ok) {
    return { ...saved.data, doc };
  }
  return read.data.revision === saved.data.revision ? read.data : 'changed';
}

function useReturnFocus(open: Open | null, back: React.RefObject<boolean>) {
  const header = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    if (open) {
      back.current = true;
    } else if (back.current && header.current) {
      back.current = false;
      const compact = window.matchMedia?.('(max-width: 799.95px)').matches;
      const trigger = compact ? 'button[data-compact]' : 'button:first-child';
      header.current.querySelector<HTMLButtonElement>(`nav > ${trigger}`)?.focus();
    }
  });
  return header;
}

function useRestoredNote({ writing }: WritingScreenProps, editor: Editor | null) {
  const { note, setNote } = writing.history;
  useEffect(() => {
    const clear = () => setNote(null);
    editor?.on('update', clear);
    return () => {
      editor?.off('update', clear);
    };
  }, [editor, setNote]);
  useEffect(() => {
    if (note && writing.state !== 'waiting') {
      const timer = window.setTimeout(() => setNote(null), 5000);
      return () => window.clearTimeout(timer);
    }
  }, [note, writing.state, setNote]);
  return { note: writing.state === 'waiting' ? null : note, setNote };
}

function useOpenHistory(props: WritingScreenProps, editor: Editor | null) {
  const { writing } = props;
  const [open, setOpen] = useState<Open | null>(null);
  const header = useReturnFocus(open, writing.history.returnFocus);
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

function loadRestored(
  writing: WritingScreenProps['writing'],
  editor: Editor,
  result: LessonPage | 'copy',
  next: PageDoc,
) {
  if (result === 'copy') {
    writing.saver.startCopy();
  } else {
    writing.history.restored({ ...result, doc: next });
  }
  const part = writing.load(next, result === 'copy');
  editor.commands.setContent(part.content.length ? part : '', { emitUpdate: false });
}

export function useHistory(props: WritingScreenProps, editor: Editor | null) {
  const { writing, packing, onReread } = props;
  const { open, header, note, setNote, close, show } = useOpenHistory(props, editor);
  const apply = async (version: Version, doc: PageDoc) => {
    if (!open || !editor) {
      return 'failed' as const;
    }
    const packed = packing?.has === true;
    const source = version.pageId === open.page.id ? doc : placed(doc, packed);
    const load = (page: LessonPage | 'copy') =>
      loadRestored(writing, editor, page, placed(page === 'copy' ? doc : page.doc, packed));
    const result = await restore(open.page, version, source);
    if (result === 'uncertain') {
      writing.saver.rememberUnanswered(source, load);
      return 'failed' as const;
    }
    if (result === 'changed' || result === 'failed') {
      return result;
    }
    load(result);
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
