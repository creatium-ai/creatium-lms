'use client';

import { useRouter } from 'next/navigation';
import { useState, type JSX, type RefObject } from 'react';
import { refreshAfterChange } from '../../../../_update/old-page';
import * as Choice from '../../people/_choose/styles';
import { useHeight } from '../../people/_choose/useHeight';
import { AddToGroup } from '../_groups/AddToGroup';
import { BulkDueDialog } from './BulkDueDialog';
import { ChosenBar } from './ChosenBar';
import { LearnersList, type LearnersListProps } from './LearnersList';
import type { BulkWho } from './useBulkDue';
import { useDateSelection } from './useDateSelection';

interface BulkProps extends Omit<LearnersListProps, 'selection'> {
  /** Only someone who can manage enrollments can change dates. */
  courseId?: string;
  listRef: RefObject<HTMLDivElement | null>;
  /** Everyone the filter leaves, where the list has more pages than this one. */
  filter?: BulkWho;
  /** Tells what was done, above the list. */
  onSaid: (words: string) => void;
}

/** Who is chosen: some rows of this page, or everyone in the list. */
function useChosen({ rows, filter, listRef }: Pick<BulkProps, 'rows' | 'filter' | 'listRef'>) {
  const { chosen, hasDates, selection, setPicked } = useDateSelection(rows);
  const [isAll, setAll] = useState(false);
  const everyone = isAll && chosen.length > 0 ? filter : undefined;
  const forget = () => {
    setPicked([]);
    setAll(false);
  };
  return {
    people: chosen,
    // Of everyone in the list, this page cannot tell.
    hasDates: hasDates || everyone !== undefined,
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

function useBulk(props: BulkProps) {
  const router = useRouter();
  const chosen = useChosen(props);
  const [changing, setChanging] = useState<BulkWho | null>(null);
  const [isGrouping, setGrouping] = useState(false);
  const done = (words: string) => {
    setChanging(null);
    setGrouping(false);
    props.onSaid(words);
    refreshAfterChange(router);
  };
  return {
    ...{ chosen, changing, setChanging, isGrouping, setGrouping },
    saved: (words: string) => {
      chosen.forget();
      done(words);
    },
    added: (words: string) => {
      chosen.clear();
      done(words);
    },
  };
}

interface OpenProps {
  courseId: string;
  listRef: BulkProps['listRef'];
  bulk: ReturnType<typeof useBulk>;
}

/** The dialog that is open for the people chosen. */
function Open({ courseId, listRef, bulk }: OpenProps): JSX.Element | null {
  const { chosen, changing } = bulk;
  if (changing) {
    return (
      <BulkDueDialog
        {...{ courseId, listRef }}
        who={changing}
        onSaved={bulk.saved}
        onClose={() => bulk.setChanging(null)}
      />
    );
  }
  return bulk.isGrouping && chosen.people.length > 0 ? (
    <AddToGroup
      courseId={courseId}
      people={chosen.people}
      onAdded={bulk.added}
      onClose={() => bulk.setGrouping(false)}
    />
  ) : null;
}

interface BarProps {
  bulk: ReturnType<typeof useBulk>;
  barRef: ReturnType<typeof useHeight>['ref'];
  filter?: BulkWho;
  busy?: boolean;
}

/** What can be done with the people chosen. */
function Bar({ bulk, barRef, filter, busy }: BarProps): JSX.Element {
  const { chosen, setChanging, setGrouping } = bulk;
  return (
    <ChosenBar
      barRef={barRef}
      count={chosen.everyone ? 'everyone' : chosen.people.length}
      busy={busy}
      onDates={chosen.hasDates ? () => setChanging(chosen.who) : undefined}
      onGroup={chosen.everyone ? undefined : () => setGrouping(true)}
      onEveryone={filter && !chosen.everyone ? chosen.chooseAll : undefined}
      onClear={chosen.clear}
    />
  );
}

/** Selection belongs to this course, filter and page only. */
export function BulkDates(props: BulkProps): JSX.Element {
  const { courseId, listRef, filter, onSaid: _onSaid, ...list } = props;
  const bulk = useBulk(props);
  const { chosen } = bulk;
  const { ref, height } = useHeight();
  const show = courseId && chosen.people.length > 0;
  return (
    <>
      {show ? <Bar {...{ bulk, filter }} barRef={ref} busy={list.busy} /> : null}
      <LearnersList {...list} selection={courseId ? chosen.selection : undefined} />
      {show ? <Choice.Room style={{ height }} /> : null}
      {courseId ? <Open {...{ courseId, listRef, bulk }} /> : null}
    </>
  );
}
