'use client';

import type { CourseEntry } from '@open-lms/contracts';
import { MAX_SEARCH_LENGTH } from '@open-lms/contracts';
import { Button, Notice, SearchField, SectionCard, ToggleGroup } from '@open-lms/maker-ui';
import { useEffect, useRef, type JSX } from 'react';
import { ENTRIES_COPY as C } from './copy';
import { EntryRow, type EntryRowProps } from './EntryRow';
import type { EntriesView } from './load';
import { RemoveDialog } from './RemoveDialog';
import * as S from './styles';
import { useAnswers } from './useAnswers';
import { useCourseEntries, type EntryList } from './useCourseEntries';

const SEARCH_WAIT_MS = 300;
const SHOWN = [
  { value: 'waiting', label: C.waiting },
  { value: 'shown', label: C.shown },
] as const;

const Filter = ({ list }: { list: EntryList }): JSX.Element => (
  <ToggleGroup
    aria-label={C.filter}
    options={SHOWN}
    value={list.show}
    onChange={(show) => void list.choose(show === 'waiting' ? 'waiting' : 'shown')}
  />
);

function emptyText({ search, show }: EntryList): string {
  if (search.trim() !== '') {
    return C.notFound;
  }
  return show === 'waiting' ? C.noneWaiting : C.noneShown;
}

/** There once there is something to search. */
function Search({ list }: { list: EntryList }): JSX.Element | null {
  return list.rows.length === 0 && list.search === '' ? null : (
    <SearchField
      aria-label={C.search}
      placeholder={C.search}
      size="md"
      maxLength={MAX_SEARCH_LENGTH}
      debounceMs={SEARCH_WAIT_MS}
      defaultValue={list.search}
      onChange={(words) => void list.find(words)}
    />
  );
}

type RowsProps = Omit<EntryRowProps, 'entry' | 'canChange'> & { list: EntryList };

function Rows({ list, ...row }: RowsProps): JSX.Element {
  if (list.rows.length === 0 && !list.failed) {
    return <S.Quiet role="status">{emptyText(list)}</S.Quiet>;
  }
  return (
    <S.List aria-label={list.show === 'waiting' ? C.waiting : C.shown}>
      {list.rows.map((entry) => (
        <EntryRow key={entry.id} entry={entry} canChange={list.canChange} {...row} />
      ))}
    </S.List>
  );
}

/** Reads the list again where the last read did not come through, or its next page. */
function Rest({ list }: { list: EntryList }): JSX.Element {
  return (
    <>
      <div role="alert">
        {list.failed ? (
          <Notice
            tone="warning"
            action={
              <Button size="sm" variant="secondary" onClick={() => void list.again()}>
                {C.retry}
              </Button>
            }
          >
            {C.unread}
          </Notice>
        ) : null}
      </div>
      {list.next !== null && !list.failed ? (
        <div>
          <Button
            variant="secondary"
            loading={list.busy}
            busyLabel={C.loading}
            onClick={() => void list.more()}
          >
            {C.more}
          </Button>
        </div>
      ) : null}
    </>
  );
}

/** What came of the last answer. It has the focus then: the entry it was about has often gone. */
function Said({ said }: { said: { text: string } | null }): JSX.Element {
  const line = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (said) {
      line.current?.focus();
    }
  }, [said]);
  return (
    <S.Said ref={line} role="status" tabIndex={-1}>
      {said?.text}
    </S.Said>
  );
}

export interface EntriesSectionProps {
  courseId: string;
  view: EntriesView;
}

/** What people added to the collections of a course: let it in, or take it out. */
export function EntriesSection({ courseId, view }: EntriesSectionProps): JSX.Element {
  const list = useCourseEntries(courseId, view);
  const { said, approving, approve, removing, setRemoving, onRemoved } = useAnswers(courseId, list);
  return (
    <SectionCard title={C.title} actions={<Filter list={list} />}>
      <S.Stack aria-busy={list.busy}>
        <Search list={list} />
        <Said said={said} />
        <Rows
          list={list}
          approving={approving}
          onApprove={(entry) => void approve(entry)}
          onRemove={setRemoving}
        />
        <Rest list={list} />
      </S.Stack>
      {removing ? (
        <RemoveDialog
          courseId={courseId}
          entry={removing}
          onRemoved={() => onRemoved(removing)}
          onClose={() => setRemoving(null)}
        />
      ) : null}
    </SectionCard>
  );
}
