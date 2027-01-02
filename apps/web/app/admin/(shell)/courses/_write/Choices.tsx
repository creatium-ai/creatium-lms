'use client';

import { styled } from '@mui/material/styles';
import {
  canEnd,
  hasRoutes,
  isEnding,
  MAX_CHOICE_LENGTH,
  MAX_CHOICES,
  reachedFrom,
  type Chapter,
  type ChapterChoice,
} from '@open-lms/contracts';
import { Button, IconButton, PlusIcon, Select, TextField, TrashIcon } from '@open-lms/maker-ui';
import { useId, useRef, type JSX } from 'react';
import type { EditingBook } from './useBook';
import { NARROW } from './write-styles';

const Panel = styled('fieldset')(({ theme }) => ({
  ...theme.typography.bodySm,
  display: 'grid',
  gap: 12,
  justifyItems: 'start',
  minWidth: 0,
  margin: '24px 0 0',
  padding: '16px 0 0',
  border: 0,
  borderTop: `1px solid ${theme.maker.border.default}`,
  color: theme.maker.text.secondary,
  '& > p': { margin: 0 },
}));
const Row = styled('div')({
  display: 'grid',
  gridTemplateColumns: 'minmax(0, 3fr) minmax(0, 2fr) auto',
  alignItems: 'start',
  gap: 8,
  width: '100%',
  '& > button': { marginTop: 24 },
  [NARROW]: {
    gridTemplateColumns: 'minmax(0, 1fr) auto',
    '& > :first-of-type': { gridColumn: '1 / -1' },
  },
});

const nameOf = ({ title }: Chapter): string => title.trim() || 'Missing title';

/** What the author should know of this chapter on the routes of the book. */
function noteOf(entries: readonly Chapter[], current: Chapter): string {
  const [first] = entries;
  if (!hasRoutes(entries)) {
    return 'Let learners choose which chapter comes next.';
  }
  if (!reachedFrom(entries, first!.id).includes(current)) {
    return 'No choice leads to this chapter yet.';
  }
  if (isEnding(current)) {
    return 'This is an ending. The lesson is done here.';
  }
  return canEnd(entries, current.id)
    ? ''
    : 'No ending can be reached from here. Lead to a chapter without choices.';
}

interface ChoiceRowProps {
  choice: ChapterChoice;
  place: number;
  others: readonly Chapter[];
  onChange: (choice: ChapterChoice) => void;
  onRemove: () => void;
}

function ChoiceRow({ choice, place, others, onChange, onRemove }: ChoiceRowProps): JSX.Element {
  return (
    <Row role="group" aria-label={`Choice ${place}`}>
      <TextField
        label="Choice"
        placeholder="What learners press"
        value={choice.label}
        maxLength={MAX_CHOICE_LENGTH}
        error={choice.label.trim() ? undefined : 'Write what learners press.'}
        onChange={(event) => onChange({ ...choice, label: event.target.value })}
      />
      <Select
        label="Goes to"
        placeholder="Choose a chapter"
        value={choice.to}
        options={others.map((entry) => ({ value: entry.id, label: nameOf(entry) }))}
        onChange={(to) => onChange({ ...choice, to })}
      />
      <IconButton aria-label={`Remove choice ${place}`} onClick={onRemove}>
        <TrashIcon />
      </IconButton>
    </Row>
  );
}

/** The choices of the open chapter, and what becomes of the book with other ones. */
function useChoices({ entries, current, change }: EditingBook) {
  const choices = current?.choices ?? [];
  const others = entries.filter((entry) => entry !== current);
  const write = (next: ChapterChoice[]) =>
    change(
      entries.map((entry) => {
        const { choices: _before, ...chapter } = entry;
        return entry === current
          ? { ...chapter, ...(next.length > 0 && { choices: next }) }
          : entry;
      }),
    );
  const add = () => {
    const after = [...entries.slice(entries.indexOf(current!) + 1), ...others];
    const target = after.find(({ id }) => !choices.some(({ to }) => to === id)) ?? after[0]!;
    write([...choices, { label: target.title.trim() || 'Continue', to: target.id }]);
  };
  const put = (at: number, choice: ChapterChoice) =>
    write(choices.map((one, place) => (place === at ? choice : one)));
  const remove = (at: number) => write(choices.filter((_, place) => place !== at));
  return { choices, others, add, put, remove };
}

interface ChoicesProps {
  book: EditingBook;
  isClosing: boolean;
}

/** Under the words of a chapter: where a learner can go from it. */
export function NextChoices({ book, isClosing }: ChoicesProps): JSX.Element | null {
  const { choices, others, add, put, remove } = useChoices(book);
  const more = useRef<HTMLButtonElement>(null);
  const note = useId();
  if (!book.current || others.length === 0) {
    return null;
  }
  return (
    <Panel aria-label="What comes next" aria-describedby={note} disabled={isClosing}>
      <p id={note}>{noteOf(book.entries, book.current)}</p>
      {choices.map((choice, at) => (
        <ChoiceRow
          key={at}
          {...{ choice, others }}
          place={at + 1}
          onChange={(next) => put(at, next)}
          onRemove={() => {
            remove(at);
            // It can be pressed again only once the choice is gone.
            requestAnimationFrame(() => more.current?.focus());
          }}
        />
      ))}
      <Button
        ref={more}
        size="sm"
        variant="secondary"
        startIcon={<PlusIcon />}
        disabled={choices.length >= MAX_CHOICES}
        onClick={add}
      >
        Add a choice
      </Button>
    </Panel>
  );
}
