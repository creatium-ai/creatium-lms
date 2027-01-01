'use client';

import { useRouter } from 'next/navigation';
import { useState, type JSX, type RefObject } from 'react';
import { refreshAfterChange } from '../../../../_update/old-page';
import * as Choice from '../../people/_choose/styles';
import { useHeight } from '../../people/_choose/useHeight';
import { AddToGroup } from '../_groups/AddToGroup';
import { ChosenBar } from './ChosenBar';
import { EditDates } from './EditDates';
import { LearnersList, type LearnersListProps } from './LearnersList';
import { useDateSelection, type Eligible } from './useDateSelection';

interface BulkProps extends Omit<LearnersListProps, 'selection'> {
  /** Only someone who can manage enrollments can change dates. */
  courseId?: string;
  listRef: RefObject<HTMLDivElement | null>;
  /** Tells what was done, above the list. */
  onSaid?: (words: string) => void;
}

function useBulk({ rows, listRef, onSaid }: BulkProps) {
  const router = useRouter();
  const { chosen, dated, selection, setPicked } = useDateSelection(rows);
  const [editing, setEditing] = useState<Eligible[] | null>(null);
  const [isGrouping, setGrouping] = useState(false);
  const clear = () => {
    setPicked([]);
    listRef.current?.focus();
  };
  const closeDates = (finished: boolean) => {
    setEditing(null);
    if (finished) {
      setPicked([]);
      refreshAfterChange(router);
    }
  };
  const added = (words: string) => {
    setGrouping(false);
    onSaid?.(words);
    clear();
    refreshAfterChange(router);
  };
  return {
    ...{ chosen, dated, selection, editing, setEditing, isGrouping, setGrouping },
    ...{ clear, closeDates, added },
  };
}

interface OpenProps {
  courseId: string;
  listRef: BulkProps['listRef'];
  bulk: ReturnType<typeof useBulk>;
}

/** The dialog that is open for the people chosen. */
function Open({ courseId, listRef, bulk }: OpenProps): JSX.Element | null {
  const { chosen, dated, editing } = bulk;
  if (editing) {
    const others = chosen.length - dated.length;
    return (
      <EditDates {...{ courseId, listRef, others }} people={editing} onClose={bulk.closeDates} />
    );
  }
  return bulk.isGrouping && chosen.length > 0 ? (
    <AddToGroup
      courseId={courseId}
      people={chosen}
      onAdded={bulk.added}
      onClose={() => bulk.setGrouping(false)}
    />
  ) : null;
}

/** Selection belongs to this course, filter and page only. */
export function BulkDates(props: BulkProps): JSX.Element {
  const { courseId, listRef, onSaid: _onSaid, ...list } = props;
  const bulk = useBulk(props);
  const { chosen, dated } = bulk;
  const { ref, height } = useHeight();
  const show = courseId && chosen.length > 0;
  return (
    <>
      {show ? (
        <ChosenBar
          barRef={ref}
          count={chosen.length}
          busy={list.busy}
          onDates={dated.length > 0 ? () => bulk.setEditing(dated) : undefined}
          onGroup={() => bulk.setGrouping(true)}
          onClear={bulk.clear}
        />
      ) : null}
      <LearnersList {...list} selection={courseId ? bulk.selection : undefined} />
      {show ? <Choice.Room style={{ height }} /> : null}
      {courseId ? <Open {...{ courseId, listRef, bulk }} /> : null}
    </>
  );
}
