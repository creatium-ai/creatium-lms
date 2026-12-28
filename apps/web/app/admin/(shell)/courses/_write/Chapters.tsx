'use client';

import { styled } from '@mui/material/styles';
import { useEditorState } from '@tiptap/react';
import type { Editor } from '@tiptap/core';
import { MAX_CHAPTERS, MAX_CHAPTER_TITLE, numbered, type Chapter } from '@open-lms/contracts';
import { useLayoutEffect, useRef, type JSX } from 'react';
import { useDrag } from '../_modules/useDrag';
import { changeLevel, dropChapter, family, groups, move } from './chapter-order';
import { newChapter, type EditingBook } from './useBook';
import { Field, Quiet } from './write-styles';

const Area = styled('section')(({ theme }) => ({
  ...theme.typography.bodySm,
  color: theme.maker.text.primary,
  cursor: 'default',
  marginBlockEnd: 16,
  paddingBlock: 8,
  borderBlock: '1px solid ' + theme.maker.border.default,
  '& button': { minHeight: 44, minWidth: 44, color: 'inherit', overflowWrap: 'anywhere' },
  '& [aria-current]': { fontWeight: 700, textDecoration: 'underline' },
  '& [data-item]': { paddingInlineStart: 24 },
  '& [data-moving]': { background: theme.maker.surface.overlay },
  '& [data-entry]': {
    display: 'grid',
    gridTemplateColumns: '44px minmax(0,1fr)',
    alignItems: 'center',
    scrollMarginBlockStart: 120,
  },
  '& [data-entry] button': { textAlign: 'start' },
  '& [role="status"]': { overflowWrap: 'anywhere' },
  '& [data-list]': { maxHeight: '30vh', overflowY: 'auto' },
  '& input': { width: '100%', minHeight: 44 },
  '& button:disabled': { opacity: 0.5, cursor: 'default' },
}));

function remove(book: EditingBook, at: number) {
  const { entries, change } = book;
  const gone = family(entries, at);
  const titles = numbered(entries)
    .slice(at, at + gone.length)
    .map((e) => e.number + ' ' + e.title)
    .join(', ');
  const reset = entries.length === gone.length ? ' This leaves one empty chapter.' : '';
  if (!window.confirm('Delete ' + titles + ' and all their content?' + reset)) {
    return;
  }
  const next = entries.filter((e) => !gone.includes(e));
  if (!next.length) {
    next.push(newChapter());
  }
  change(next, (next[at] ?? next.at(-1))!.id);
}

function Actions({ book }: { book: EditingBook }): JSX.Element {
  const { entries, change, current } = book;
  const at = entries.indexOf(current!);
  const up = move(entries, at, -1);
  const down = move(entries, at, 1);
  const nested = changeLevel(entries, at);
  const add = () => {
    const entry = newChapter();
    change([...entries, entry], entry.id);
  };
  const id = current!.id;
  return (
    <div>
      <Quiet type="button" onClick={add} disabled={entries.length >= MAX_CHAPTERS}>
        Add chapter
      </Quiet>
      <Quiet type="button" disabled={up === entries} onClick={() => change(up, id)}>
        Move up
      </Quiet>
      <Quiet type="button" disabled={down === entries} onClick={() => change(down, id)}>
        Move down
      </Quiet>
      <Quiet type="button" disabled={nested === entries} onClick={() => change(nested, id)}>
        {current!.level === 2 ? 'Make chapter' : 'Make subchapter'}
      </Quiet>
      <Quiet type="button" onClick={() => remove(book, at)}>
        Delete chapter
      </Quiet>
    </div>
  );
}

function List({ book }: { book: EditingBook }): JSX.Element {
  const { entries, change, current, select, message } = book;
  const list = useRef<HTMLDivElement>(null);
  const { drag, start } = useDrag(list, (d) => change(dropChapter(entries, d), d.key));
  const rows = numbered(entries);
  useLayoutEffect(() => {
    const chosen = list.current?.querySelector<HTMLButtonElement>('[aria-current]');
    chosen?.focus();
  }, [current?.id, message]);
  const row = (entry: Chapter) => (
    <Entry
      {...{ entry, drag, start, current, select }}
      number={rows[entries.indexOf(entry)]!.number}
    />
  );
  return (
    <div ref={list} data-list="">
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

type EntryProps = Pick<EditingBook, 'current' | 'select'> &
  ReturnType<typeof useDrag> & { entry: Chapter; number: string };
function Entry({ entry, drag, start, current, select, number }: EntryProps): JSX.Element {
  const { id, title, level } = entry;

  return (
    <div data-entry="" data-moving={drag?.key === id || undefined}>
      <Quiet
        type="button"
        style={{ touchAction: 'none' }}
        aria-label={'Select or drag ' + number}
        onPointerDown={(event) => start(event, { key: id, of: level === 1 ? 'module' : 'item' })}
        onClick={() => select(id)}
      >
        &#9776;
      </Quiet>
      <Quiet
        type="button"
        aria-current={current === entry ? 'true' : undefined}
        onClick={() => select(id)}
      >
        {number} {title}
      </Quiet>
    </div>
  );
}

interface Props {
  book: EditingBook;
  editor: Editor;
}
export function Chapters({ book, editor }: Props): JSX.Element {
  const packed = useEditorState({
    editor,
    selector: ({ editor: open }) =>
      open.state.doc.content.content.some((node) => node.type.name === 'package'),
  });
  const { entries, current, change, convert } = book;
  if (packed) {
    return <p>Books cannot contain SCORM packages.</p>;
  }
  if (!current) {
    return (
      <Quiet type="button" onClick={convert}>
        Make a book
      </Quiet>
    );
  }
  function rename(title: string) {
    change(entries.map((e) => (e === current ? { ...e, title } : e)));
  }
  return (
    <Area aria-label="Chapters">
      <List book={book} />
      <Actions book={book} />
      <div role="status">{book.message}</div>
      {book.entries.some((entry) => !entry.title.trim()) && (
        <p>Enter a title for each chapter to save.</p>
      )}
      <label>
        Chapter title
        <Field
          value={current.title}
          maxLength={MAX_CHAPTER_TITLE}
          aria-invalid={!current.title.trim() || undefined}
          onChange={(event) => rename(event.target.value)}
        />
      </label>
    </Area>
  );
}
