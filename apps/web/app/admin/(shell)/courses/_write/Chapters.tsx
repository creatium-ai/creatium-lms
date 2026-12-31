'use client';

import { Panel, Name } from './chapter-styles';
import type { Editor } from '@tiptap/core';
import { useEditorState } from '@tiptap/react';
import { MAX_CHAPTER_TITLE, numbered, type Chapter } from '@open-lms/contracts';
import { BookIcon, Button, IconButton } from '@open-lms/maker-ui';
import { useId, useLayoutEffect, useRef, type JSX } from 'react';
import { useDrag } from '../_modules/useDrag';
import { dropChapter, groups } from './chapter-order';
import { keepBelowBar } from './below-bar';
import { ChapterActions } from './ChapterActions';
import type { EditingBook } from './useBook';
import { Quiet, Bad } from './write-styles';

export function ChapterTitle({ book }: { book: EditingBook }): JSX.Element | null {
  const { entries, current, change, focus } = book;
  const input = useRef<HTMLInputElement>(null);
  const error = useId();
  useLayoutEffect(() => {
    if (focus.current === 'title') {
      focus.current = null;
      input.current?.focus();
      input.current?.select();
    }
  }, [current?.id, focus]);
  if (!current) {
    return null;
  }
  const invalid = !current.title.trim();
  const rename = (title: string) =>
    change(entries.map((e) => (e === current ? { ...e, title } : e)));
  return (
    <>
      <Name
        ref={input}
        aria-label="Chapter title"
        aria-invalid={invalid || undefined}
        aria-describedby={invalid ? error : undefined}
        value={current.title}
        maxLength={MAX_CHAPTER_TITLE}
        onChange={(event) => rename(event.target.value)}
      />
      {invalid && <Bad id={error}>Enter a chapter title to save.</Bad>}
    </>
  );
}

function List({ book }: { book: EditingBook }): JSX.Element {
  const { entries, change, focus } = book;
  const list = useRef<HTMLDivElement>(null);
  const drag = useDrag(list, (d) => change(dropChapter(entries, d), d.key, 'entry'));
  const rows = numbered(entries);
  useLayoutEffect(() => {
    if (focus.current === 'entry') {
      focus.current = null;
      list.current?.querySelector<HTMLButtonElement>('[aria-current]')?.focus();
    }
  });
  const row = (entry: Chapter) => (
    <Entry {...{ entry, drag, book }} number={rows[entries.indexOf(entry)]!.number} />
  );
  return (
    <div ref={list} data-list="" aria-label="Chapter order" role="group">
      {groups(entries).map(({ main, items }) => (
        <div key={main.id} data-module={main.id}>
          {row(main)}
          {items.map((item) => (
            <div key={item.id} data-item={item.id}>
              {row(item)}
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}

interface EntryProps {
  entry: Chapter;
  book: EditingBook;
  drag: ReturnType<typeof useDrag>;
  number: string;
}
function Entry({ entry, drag, book, number }: EntryProps): JSX.Element {
  const { id, title, level } = entry;
  const active = book.current === entry;
  const choose = () => {
    if (!active) {
      book.focus.current = 'entry';
    }
    book.select(id);
  };
  const shift = drag.drag?.key === id ? drag.drag.shift : 0;
  return (
    <div
      data-row=""
      data-active={active || undefined}
      style={{ transform: 'translateY(' + shift + 'px)' }}
    >
      <IconButton
        style={{ touchAction: 'none', cursor: 'grab' }}
        aria-label={'Drag to reorder or select chapter ' + number}
        onPointerDown={(event) =>
          drag.start(event, { key: id, of: level === 1 ? 'module' : 'item' })
        }
        onClick={choose}
      >
        <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true">
          {[6, 12, 18].map((y) => (
            <g key={y}>
              <circle cx="9" cy={y} r="1.6" />
              <circle cx="15" cy={y} r="1.6" />
            </g>
          ))}
        </svg>
      </IconButton>
      <Quiet type="button" aria-current={active ? 'true' : undefined} onClick={choose}>
        {number} {title.trim() || 'Missing title'}
      </Quiet>
    </div>
  );
}

interface ChapterProps {
  book: EditingBook;
  editor: Editor;
  isAdding: boolean;
}

export function Chapters({ book, editor, isAdding }: ChapterProps): JSX.Element {
  const packed = useEditorState({
    editor,
    selector: ({ editor: open }) =>
      open.state.doc.content.content.some((node) => node.type.name === 'package'),
  });
  if (packed) {
    return <Panel ref={keepBelowBar}>Books cannot contain SCORM packages.</Panel>;
  }
  return (
    <Panel ref={keepBelowBar} aria-label="Chapters" disabled={isAdding}>
      <div role="status">
        {isAdding &&
          'Wait for the picture to finish uploading before changing chapters or closing the editor.'}
      </div>
      {book.current ? (
        <details open>
          <summary>Chapters ({book.entries.length})</summary>
          <List book={book} />
          <ChapterActions book={book} />
        </details>
      ) : (
        <Button fullWidth variant="secondary" startIcon={<BookIcon />} onClick={book.convert}>
          Make a book
        </Button>
      )}
    </Panel>
  );
}
