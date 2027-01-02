'use client';

import { styled } from '@mui/material/styles';
import { MAX_CHAPTERS, numbered, withoutChapters, type Chapter } from '@open-lms/contracts';
import {
  ArrowUpIcon,
  Button,
  ChevronLeftIcon,
  ChevronRightIcon,
  ConfirmDialog,
  IconButton,
  PlusIcon,
  TrashIcon,
} from '@open-lms/maker-ui';
import { useState, type JSX } from 'react';
import { VisuallyHidden } from '../../../_ui/parts';
import { changeLevel, family, insert, move } from './chapter-order';
import { newChapter, type EditingBook } from './useBook';

const Actions = styled('div')(({ theme }) => ({
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'center',
  gap: 4,
  borderTop: '1px solid ' + theme.maker.border.default,
  marginTop: 6,
  paddingTop: 6,
  '&>button': { minWidth: 44, flexGrow: 1 },
  '&>button:nth-of-type(2) svg': { transform: 'rotate(180deg)' },
  '&>button:nth-of-type(4)': { marginInlineStart: 12, flexGrow: 0 },
  '&>button:nth-of-type(n+5)': { flexBasis: '45%' },
  '@media(min-width:1280px)': { '&>button:nth-of-type(n+5)': { flexBasis: '100%' } },
}));
type Props = { book: EditingBook };

function Remove({ book }: Props): JSX.Element {
  const [asking, ask] = useState(false);
  const { entries, current, change } = book;
  const at = entries.indexOf(current!);
  const lost = family(entries, at);
  const names = numbered(entries)
    .slice(at, at + lost.length)
    .map((e) => e.number + ' ' + (e.title.trim() || 'Missing title'));
  const remove = () => {
    const next = withoutChapters(entries, lost);
    if (!next.length) {
      next.push(newChapter());
    }
    ask(false);
    change(next, (next[at] ?? next.at(-1))!.id, 'entry');
  };
  const check =
    lost.length > 1 ||
    lost.some((e) => e.content.length > 0 || (e.title.trim() && e.title !== 'New chapter'));
  return (
    <>
      <IconButton
        aria-label="Delete chapter"
        variant="danger"
        onClick={() => (check ? ask(true) : remove())}
      >
        <TrashIcon />
      </IconButton>
      <ConfirmDialog
        open={asking}
        tone="danger"
        title="Delete chapter?"
        message={`You will delete ${names.join(', ')} and all ${lost.length > 1 ? 'their' : 'its'} content.`}
        confirmLabel="Delete"
        onConfirm={remove}
        onClose={() => ask(false)}
      />
    </>
  );
}

function Add({ book, level }: Props & { level: Chapter['level'] }): JSX.Element {
  const { entries, current, change } = book;
  const add = () => {
    const entry = { ...newChapter(), level };
    change(insert(entries, entries.indexOf(current!), entry), entry.id, 'title');
  };
  return (
    <Button
      disabled={entries.length >= MAX_CHAPTERS}
      size="sm"
      variant="secondary"
      startIcon={<PlusIcon />}
      onClick={add}
    >
      {level === 1 ? 'Add chapter' : 'Add subchapter'}
    </Button>
  );
}

export function ChapterActions({ book }: Props): JSX.Element {
  const { entries, current, change } = book;
  const at = entries.indexOf(current!);
  const shift = (step: number) => {
    const next = move(entries, at, step);
    const end = move(next, next.indexOf(current!), step) === next;
    return (
      <IconButton
        aria-label={step < 0 ? 'Move up' : 'Move down'}
        disabled={next === entries}
        onClick={() => change(next, current!.id, end ? 'entry' : null)}
      >
        <ArrowUpIcon />
      </IconButton>
    );
  };
  const changed = changeLevel(entries, at);
  const root = current!.level === 1;
  return (
    <Actions>
      {shift(-1)}
      {shift(1)}
      <IconButton
        aria-label={root ? 'Make subchapter' : 'Make chapter'}
        disabled={changed === entries}
        onClick={() =>
          change(changed, current!.id, changeLevel(changed, at) === changed ? 'entry' : null)
        }
      >
        {root ? <ChevronRightIcon /> : <ChevronLeftIcon />}
      </IconButton>
      <Remove book={book} />
      <Add book={book} level={1} />
      <Add book={book} level={2} />
      <VisuallyHidden role="status">{book.message}</VisuallyHidden>
    </Actions>
  );
}
