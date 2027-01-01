'use client';

import { Button } from '@open-lms/maker-ui';
import { useRouter } from 'next/navigation';
import { useState, type JSX, type RefObject } from 'react';
import { refreshAfterChange } from '../../../../_update/old-page';
import * as Choice from '../../people/_choose/styles';
import { useHeight } from '../../people/_choose/useHeight';
import { BULK_COPY as C, selected } from './bulk-due-copy';
import { BulkDueDialog } from './BulkDueDialog';
import { LearnersList, type LearnersListProps } from './LearnersList';
import type { BulkWho } from './useBulkDue';
import { useDateSelection } from './useDateSelection';

interface BulkProps extends Omit<LearnersListProps, 'selection'> {
  /** Only someone who can manage enrollments can change dates. */
  courseId?: string;
  listRef: RefObject<HTMLDivElement | null>;
  /** Everyone the filter leaves, where the list has more pages than this one. */
  filter?: BulkWho;
  onSaved: (words: string) => void;
}

/** Who is chosen: some rows of this page, or everyone in the list. */
function useChosen({ rows, filter, listRef }: Pick<BulkProps, 'rows' | 'filter' | 'listRef'>) {
  const { chosen, selection, setPicked } = useDateSelection(rows);
  const [isAll, setAll] = useState(false);
  const everyone = isAll && chosen.length > 0 ? filter : undefined;
  const forget = () => {
    setPicked([]);
    setAll(false);
  };
  return {
    count: chosen.length,
    // Another choice of rows is a choice of those rows.
    selection: selection && {
      ...selection,
      onChange: (keys: string[]) => {
        setAll(false);
        selection.onChange(keys);
      },
    },
    everyone,
    who: everyone ?? { people: chosen.map(({ userId }) => userId) },
    chooseAll: () => setAll(true),
    forget,
    clear: () => {
      forget();
      listRef.current?.focus();
    },
  };
}

interface BarProps {
  chosen: ReturnType<typeof useChosen>;
  canChooseAll: boolean;
  busy?: boolean;
  onChange: () => void;
  barRef: ReturnType<typeof useHeight>['ref'];
}

/** How many are chosen, and what can be done with them. */
function Bar({ chosen, canChooseAll, busy, onChange, barRef }: BarProps): JSX.Element {
  return (
    <Choice.Bar ref={barRef} aria-label="Selected learners">
      <Choice.Count role="status">{chosen.everyone ? C.all : selected(chosen.count)}</Choice.Count>
      <Choice.Actions>
        <Button disabled={busy} onClick={onChange}>
          {C.change}
        </Button>
      </Choice.Actions>
      {canChooseAll && !chosen.everyone ? (
        <Button variant="tertiary" onClick={chosen.chooseAll}>
          {C.everyone}
        </Button>
      ) : null}
      <Button variant="tertiary" onClick={chosen.clear}>
        Clear
      </Button>
    </Choice.Bar>
  );
}

/** Selection belongs to this course, filter and page only. */
export function BulkDates({ courseId, listRef, filter, onSaved, ...list }: BulkProps): JSX.Element {
  const router = useRouter();
  const chosen = useChosen({ rows: list.rows, filter, listRef });
  const [changing, setChanging] = useState<BulkWho | null>(null);
  const { ref, height } = useHeight();
  const show = courseId && chosen.count > 0;
  const saved = (words: string) => {
    setChanging(null);
    chosen.forget();
    onSaved(words);
    refreshAfterChange(router);
  };
  return (
    <>
      {show ? (
        <Bar
          barRef={ref}
          chosen={chosen}
          canChooseAll={filter !== undefined}
          busy={list.busy}
          onChange={() => setChanging(chosen.who)}
        />
      ) : null}
      <LearnersList {...list} selection={courseId ? chosen.selection : undefined} />
      {show ? <Choice.Room style={{ height }} /> : null}
      {courseId && changing ? (
        <BulkDueDialog
          courseId={courseId}
          who={changing}
          onSaved={saved}
          onClose={() => setChanging(null)}
          listRef={listRef}
        />
      ) : null}
    </>
  );
}
