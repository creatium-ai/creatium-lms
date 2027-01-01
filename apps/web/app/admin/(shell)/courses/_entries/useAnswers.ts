'use client';

import type { CourseEntry } from '@open-lms/contracts';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { refreshAfterChange, unlessOld } from '../../../../_update/old-page';
import { approveEntryAction, type EntryOutcome, type Lost } from './actions';
import { saidApproved, saidRemoved, troubleOf, writerOf } from './copy';
import type { EntryList } from './useCourseEntries';

/** What is done with an entry, and what came of it. */
export function useAnswers(courseId: string, list: EntryList) {
  const router = useRouter();
  const [approving, setApproving] = useState<string | null>(null);
  const [removing, setRemoving] = useState<CourseEntry | null>(null);
  const [said, setSaid] = useState<{ text: string } | null>(null);
  const after = (text: string) => {
    setSaid({ text });
    void list.again();
    // How far its writer is can be changed too.
    refreshAfterChange(router);
  };
  const approve = async (entry: CourseEntry): Promise<void> => {
    setApproving(entry.id);
    const asked = approveEntryAction({ courseId, entryId: entry.id }, entry.changedAt);
    const outcome = await unlessOld<EntryOutcome | Lost>(asked, { kind: 'lost' });
    setApproving(null);
    if (outcome) {
      const done = saidApproved(writerOf(entry), entry.onlyAuthors);
      after(outcome.kind === 'saved' ? done : troubleOf(outcome.kind));
    }
  };
  const onRemoved = (entry: CourseEntry) => {
    setRemoving(null);
    after(saidRemoved(writerOf(entry)));
  };
  return { said, approving, approve, removing, setRemoving, onRemoved };
}
