'use client';

import type { LessonFile } from '@open-lms/contracts';
import { useState, type JSX } from 'react';
import { ReplaceFileDialog } from '../../_lesson-file/ReplaceFileDialog';
import type { LibraryCard } from '../load';
import { changeItemAction } from './actions';
import { CHANGE_COPY as C, notChanged } from './change-copy';
import type { ChangeItemAnswer } from './change-item';

const UNREACHABLE = { kind: 'unreachable' } as const;

/** Nothing of the item is on the screen here, so the next press is about it as it now is. */
const CHANGED =
  'Someone changed this item just now, so the file was not replaced. Replace it again.';

const problemOf = (answer: Exclude<ChangeItemAnswer, { kind: 'changed' }>): string => {
  if (answer.kind === 'changed_elsewhere') {
    return CHANGED;
  }
  return notChanged(answer.kind === 'invalid' ? { kind: 'failed', requestId: null } : answer);
};

interface ReplaceItemFileProps {
  item: LibraryCard;
  onSaved: (title: string) => void;
  onClose: () => void;
}

/** Puts another file in an item of the library. */
export function ReplaceItemFile({ item, onSaved, onClose }: ReplaceItemFileProps): JSX.Element {
  const [seen, setSeen] = useState(item.updatedAt);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const replace = async ({ fileId }: LessonFile) => {
    setBusy(true);
    setProblem(null);
    const body = { content: { kind: 'file', fileId }, seenUpdatedAt: seen };
    const answer = await changeItemAction(item.id, body).catch(() => UNREACHABLE);
    setBusy(false);
    if (answer.kind === 'changed') {
      onSaved(answer.title);
      return;
    }
    if (answer.kind === 'changed_elsewhere') {
      setSeen(answer.latest.updatedAt);
    }
    setProblem(problemOf(answer));
  };
  return (
    <ReplaceFileDialog
      lead={C.replaceNote}
      busy={busy}
      problem={problem}
      onReplace={(file) => void replace(file)}
      onClose={onClose}
    />
  );
}
