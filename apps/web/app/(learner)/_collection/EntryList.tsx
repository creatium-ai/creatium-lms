'use client';

import { MAX_SEARCH_LENGTH, type CollectionEntry } from '@open-lms/contracts';
import { Button, Notice, SearchField, Select } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { EntryValue } from '../../_ui/EntryValue';
import { LocalDate } from '../_courses/LocalDate';
import { COLLECTION_COPY as C, TROUBLE, yourGroup } from './copy';
import * as S from './styles';
import type { Entries } from './use-entries';
import { ownGroupIn } from './use-entry-form';

const SEARCH_WAIT_MS = 300;

interface OneProps {
  /** While a form is open nothing here can take its place, with what is typed in it. */
  isTyping: boolean;
  onChange: (entry: CollectionEntry) => void;
  onRemove: (entry: CollectionEntry) => void;
}

interface EntryProps {
  entry: CollectionEntry;
  /** Other groups read what is added now, so an entry that they do not read says so. */
  isShared: boolean;
}

const nameOf = ({ mine, person }: CollectionEntry): string => (mine ? C.you : (person ?? C.noName));

/** What a screen reader says after "Change" and "Remove", as each entry has both. */
const aboutOf = ({ answers }: CollectionEntry): string => answers[0]?.value ?? '';

const Answers = ({ answers }: Pick<CollectionEntry, 'answers'>): JSX.Element => (
  <S.Answers>
    {answers.map((answer) => (
      <div key={answer.fieldId}>
        <dt>{answer.label}</dt>
        <dd>
          <EntryValue answer={answer} />
        </dd>
      </div>
    ))}
  </S.Answers>
);

/** Who does not read it, where others read the entries beside it. */
const WhoNot = ({ entry, isShared }: EntryProps): JSX.Element => (
  <>
    {entry.waiting ? <span>{C.waiting}</span> : null}
    {entry.onlyAuthors ? <span>{C.private}</span> : null}
    {entry.ownGroup && isShared ? <span>{C.ownGroup}</span> : null}
  </>
);

function Entry({
  entry,
  isTyping,
  isShared,
  onChange,
  onRemove,
}: OneProps & EntryProps): JSX.Element {
  const own = [
    [C.change, onChange],
    [C.remove, onRemove],
  ] as const;
  return (
    <S.Entry>
      <S.Who>
        {nameOf(entry)}
        <span>
          <LocalDate iso={entry.addedAt} short />
        </span>
        <WhoNot entry={entry} isShared={isShared} />
      </S.Who>
      <Answers answers={entry.answers} />
      {entry.mine && !isTyping ? (
        <S.Buttons>
          {own.map(([words, press]) => (
            <Button
              key={words}
              size="sm"
              variant="secondary"
              aria-label={`${words}: ${aboutOf(entry)}`}
              onClick={() => press(entry)}
            >
              {words}
            </Button>
          ))}
        </S.Buttons>
      ) : null}
    </S.Entry>
  );
}

/** Whose entries: offered where somebody can read those of more than one group. */
function WhoseEntries({ list, group, showGroup }: Entries): JSX.Element | null {
  const groups = list?.groups?.items ?? [];
  if (groups.length < 2) {
    return null;
  }
  const named = groups.map(({ id, name, mine }) => ({
    value: id,
    label: mine ? yourGroup(name) : name,
  }));
  return (
    <Select
      label={<S.Prompt>{C.group}</S.Prompt>}
      options={[{ value: '', label: C.allGroups }, ...named]}
      value={group}
      onChange={showGroup}
    />
  );
}

function Said({ list, isReading, search }: Entries): JSX.Element {
  const nothing = search === '' ? C.none : C.notFound;
  const isEmpty = list !== null && list.items.length === 0 && !isReading;
  return (
    <S.Quiet role="status" hidden={!isEmpty && list !== null}>
      {list === null && isReading ? C.loading : null}
      {isEmpty ? nothing : null}
    </S.Quiet>
  );
}

const Search = ({ search, find }: Entries): JSX.Element => (
  <SearchField
    aria-label={C.search}
    placeholder={C.search}
    size="md"
    maxLength={MAX_SEARCH_LENGTH}
    debounceMs={SEARCH_WAIT_MS}
    defaultValue={search}
    onChange={find}
  />
);

function Unread({ again }: Entries): JSX.Element {
  const action = (
    <Button size="sm" variant="secondary" onClick={again}>
      {C.again}
    </Button>
  );
  return (
    <Notice role="alert" tone="warning" action={action}>
      {TROUBLE.unread}
    </Notice>
  );
}

/** Everything that may be read, the newest first. The search is there once there is something. */
export function EntryList({ entries, ...one }: OneProps & { entries: Entries }): JSX.Element {
  const { list, isUnread, isReading, search, more } = entries;
  const items = list?.items ?? [];
  const isShared = ownGroupIn(list?.groups) === undefined;
  const hasMore = typeof list?.nextCursor === 'string';
  return (
    <>
      <WhoseEntries {...entries} />
      {items.length > 0 || search !== '' ? <Search {...entries} /> : null}
      {isUnread ? <Unread {...entries} /> : null}
      <Said {...entries} />
      {items.length > 0 ? (
        <S.List>
          {items.map((entry) => (
            <Entry key={entry.id} entry={entry} isShared={isShared} {...one} />
          ))}
        </S.List>
      ) : null}
      {hasMore ? (
        <S.Buttons>
          <Button variant="secondary" loading={isReading} onClick={more}>
            {C.more}
          </Button>
        </S.Buttons>
      ) : null}
    </>
  );
}
