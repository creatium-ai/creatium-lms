import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { refreshAfterChange } from '../../../../_update/old-page';
import { markLearnerAction, unmarkLearnerAction } from '../_actions/actions';
import type { MarkResult } from '../_actions/mark';
import type { LearnerRow } from '../_learners/model';
import { marked, undoFailed, undone } from './mark-copy';
import { seenOf, type Mark } from './model';

/** Somebody in the list of learners, and how their course was marked when it was shown. */
export type Markable = Pick<LearnerRow, 'key' | 'userId' | 'name' | 'mark'>;

type Say = (message: { text: string; ok: boolean }) => void;

const said = (result: MarkResult, name: string) =>
  result.kind === 'done'
    ? { ok: true, text: undone(name, result.completedAt) }
    : { ok: false, text: undoFailed(result, name) };

/** Who the two dialogs about a mark are open for. */
export interface OpenedMarks {
  marking: Markable | null;
  undoing: Markable | null;
  mark: (who: Markable) => void;
  undo: (who: Markable) => void;
  /** Closes either, saved or not. */
  close: () => void;
}

/** Marking a learner as complete, and taking that back, which is asked first. */
export function useMarks(courseId: string, say: Say, opened: OpenedMarks) {
  const router = useRouter();
  const { undoing, close } = opened;
  const [busy, setBusy] = useState(false);

  const takeBack = async ({ userId, name, mark }: Markable): Promise<void> => {
    setBusy(true);
    const unreachable = { kind: 'unreachable' } as const;
    const result = await unmarkLearnerAction(courseId, userId, seenOf(mark)).catch(
      () => unreachable,
    );
    say(said(result, name));
    setBusy(false);
    close();
    refreshAfterChange(router);
  };

  return {
    ...opened,
    busy,
    send: ({ userId }: Markable, mark: Mark, was: Mark | null) =>
      markLearnerAction(courseId, userId, { ...mark, was }),
    onMarked: ({ name }: Markable) => {
      say({ ok: true, text: marked(name) });
      close();
      refreshAfterChange(router);
    },
    takeBack: () => (undoing && !busy ? takeBack(undoing) : Promise.resolve()),
  };
}

export type Marks = ReturnType<typeof useMarks>;
