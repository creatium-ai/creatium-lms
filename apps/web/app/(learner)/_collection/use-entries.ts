'use client';

import type { CollectionEntries, CollectionEntry } from '@open-lms/contracts';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useHasLeft } from '../../_ui/useHasLeft';
import { readEntries, removeEntry, type EntriesAsked } from '../_client/entries';
import { isTransient } from '../_client/learner-api';
import type { LivePlayable } from '../_course/use-course';

/** The next page under the ones before it. One that moved meanwhile stands in it only once. */
function joined(now: CollectionEntries | null, next: CollectionEntries): CollectionEntries {
  const shown = now?.items ?? [];
  const isNew = ({ id }: CollectionEntry) => !shown.some((entry) => entry.id === id);
  return { ...next, items: [...shown, ...next.items.filter(isNew)] };
}

/** Only the answer to the last question is given: a slow one can come after it. Else null. */
function useLastAnswer(attemptId: string) {
  const hasLeft = useHasLeft();
  const turn = useRef(0);
  const [isReading, setReading] = useState(true);
  const ask = useCallback(
    async (asked: EntriesAsked) => {
      turn.current += 1;
      const mine = turn.current;
      setReading(true);
      const answer = await readEntries(attemptId, asked);
      if (hasLeft.current || mine !== turn.current) {
        return null;
      }
      setReading(false);
      return answer;
    },
    [attemptId, hasLeft],
  );
  return { ask, isReading };
}

/** Another group can be chosen for them, or for the lesson, while its entries are asked for. */
const isGroupGone = ({ group }: EntriesAsked, { groups }: CollectionEntries): boolean =>
  group !== undefined && !groups?.items.some(({ id }) => id === group);

interface Reading extends Pick<LivePlayable, 'fail'> {
  attemptId: string;
  asked: EntriesAsked;
  onGroupGone: () => void;
}

/** Reads what is asked for, again each time that is something else. */
function useReading({ attemptId, asked, onGroupGone, fail }: Reading) {
  const [list, setList] = useState<CollectionEntries | null>(null);
  const [isUnread, setUnread] = useState(false);
  const { ask, isReading } = useLastAnswer(attemptId);
  const read = async (cursor?: string): Promise<void> => {
    const answer = await ask({ ...asked, cursor });
    if (answer === null) {
      return;
    }
    setUnread(!answer.ok);
    if (!answer.ok) {
      return isTransient(answer.failure) ? undefined : fail(answer.failure);
    }
    if (isGroupGone(asked, answer.data)) {
      return onGroupGone();
    }
    setList((now) => (cursor ? joined(now, answer.data) : answer.data));
  };
  // As it is now: a function that changes with each drawing must not read the list again.
  const latest = useRef(read);
  useEffect(() => {
    latest.current = read;
  });
  useEffect(() => void latest.current(), [attemptId, asked]);
  return { list, isUnread, isReading, read };
}

/** The entries somebody may read, as far as they asked for them. */
export function useEntries(attemptId: string, { fail }: Pick<LivePlayable, 'fail'>) {
  const [asked, setAsked] = useState<EntriesAsked>({ search: '' });
  const { search, group = '' } = asked;
  const onGroupGone = () => setAsked({ search });
  const { read, ...reading } = useReading({ attemptId, asked, onGroupGone, fail });
  const find = (term: string): void => {
    const next = term.trim();
    if (next !== search) {
      setAsked({ ...asked, search: next });
    }
  };
  return {
    ...reading,
    search,
    /** Empty for all of them. */
    group,
    find,
    showGroup: (id: string) => setAsked({ search, ...(id && { group: id }) }),
    again: () => void read(),
    more: () => void read(reading.list?.nextCursor ?? undefined),
  };
}
export type Entries = ReturnType<typeof useEntries>;

interface Removing {
  attemptId: string;
  live: LivePlayable;
  onRemoved: () => void;
}

/** Asks first, as an entry does not come back. */
export function useRemoving({ attemptId, live, onRemoved }: Removing) {
  const [asked, ask] = useState<CollectionEntry | null>(null);
  const [isRemoving, setRemoving] = useState(false);
  const [hasFailed, setFailed] = useState(false);
  const confirm = async (): Promise<void> => {
    if (!asked || isRemoving) {
      return;
    }
    setRemoving(true);
    const answer = await removeEntry(attemptId, asked.id);
    setRemoving(false);
    ask(null);
    // One that is gone already is what was wanted.
    if (answer.ok || answer.failure.code === 'not_found') {
      onRemoved();
    } else if (isTransient(answer.failure)) {
      setFailed(true);
    } else {
      live.fail(answer.failure);
    }
  };
  return {
    asked,
    isRemoving,
    hasFailed,
    ask: (entry: CollectionEntry) => {
      setFailed(false);
      ask(entry);
    },
    cancel: () => ask(null),
    confirm,
  };
}
