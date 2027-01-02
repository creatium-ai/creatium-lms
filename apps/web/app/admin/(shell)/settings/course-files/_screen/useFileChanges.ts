'use client';

import type { CourseBackup } from '@open-lms/contracts';
import { useRef, useState } from 'react';
import type { ImportedCourse } from '../../../../../_api/course-file-answer';
import { newId } from '../../../../../_ui/new-id';
import { deleteBackupAction } from '../_actions';
import { deletedText, notDeleted, notRestored } from '../_copy';
import { restoreFile } from './restore';

/** After these the course may be there. The next try has to be known as the same one. */
const UNCLEAR: readonly string[] = ['unreachable', 'unexpected', 'internal'];

export type Said = { made: ImportedCourse } | { done: string } | { refused: string };
export interface Question {
  file: CourseBackup;
  about: 'restore' | 'delete';
}

async function deleted({ id, title }: CourseBackup): Promise<Said> {
  const code = await deleteBackupAction(id).catch(() => 'unreachable');
  return code === null ? { done: deletedText(title) } : { refused: notDeleted(code) };
}

/** Asks first, then makes a draft of one file or deletes it, one at a time. */
export function useFileChanges() {
  const [asked, setAsked] = useState<Question | null>(null);
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<Said | null>(null);
  const keys = useRef(new Map<string, string>());

  const restored = async (file: CourseBackup): Promise<Said> => {
    const key = keys.current.get(file.id) ?? newId();
    keys.current.set(file.id, key);
    const end = await restoreFile(file, key);
    if (end.ok || !UNCLEAR.includes(end.code)) {
      keys.current.delete(file.id);
    }
    return end.ok ? { made: end.made } : { refused: notRestored(end.code, end.limit) };
  };
  const run = async ({ file, about }: Question): Promise<void> => {
    setBusy(true);
    const answer = await (about === 'delete' ? deleted : restored)(file);
    setBusy(false);
    setAsked(null);
    setSaid(answer);
  };
  return {
    asked,
    busy,
    said,
    ask: (about: Question['about']) => (file: CourseBackup) => {
      setSaid(null);
      setAsked({ file, about });
    },
    close: () => setAsked(null),
    confirm: () => {
      if (asked && !busy) {
        void run(asked);
      }
    },
  };
}
export type FileChanges = ReturnType<typeof useFileChanges>;
