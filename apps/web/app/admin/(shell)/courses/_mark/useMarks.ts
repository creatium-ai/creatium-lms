import { useRouter } from 'next/navigation';
import { useState } from 'react';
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

/** Marking a learner as complete, and taking that back, which is asked first. */
export function useMarks(courseId: string, say: Say) {
  const router = useRouter();
  const [marking, setMarking] = useState<Markable | null>(null);
  const [undoing, setUndoing] = useState<Markable | null>(null);
  const [busy, setBusy] = useState(false);

  const takeBack = async ({ userId, name, mark }: Markable): Promise<void> => {
    setBusy(true);
    const unreachable = { kind: 'unreachable' } as const;
    const result = await unmarkLearnerAction(courseId, userId, seenOf(mark)).catch(
      () => unreachable,
    );
    say(said(result, name));
    setBusy(false);
    setUndoing(null);
    router.refresh();
  };

  return {
    marking,
    undoing,
    busy,
    mark: (who: Markable) => setMarking(who),
    undo: (who: Markable) => setUndoing(who),
    close: () => {
      setMarking(null);
      setUndoing(null);
    },
    send: ({ userId }: Markable, mark: Mark, was: Mark | null) =>
      markLearnerAction(courseId, userId, { ...mark, was }),
    onMarked: ({ name }: Markable) => {
      say({ ok: true, text: marked(name) });
      setMarking(null);
      router.refresh();
    },
    takeBack: () => (undoing && !busy ? takeBack(undoing) : Promise.resolve()),
  };
}

export type Marks = ReturnType<typeof useMarks>;
