'use client';

import type { CourseBackup } from '@open-lms/contracts';
import { useRef, useState } from 'react';
import type { ImportedCourse } from '../../../../../_api/course-file-answer';
import { newId } from '../../../../../_ui/new-id';
import { notRestored } from '../_copy';
import { restoreFile } from './restore';

/** After these the course may be there. The next try has to be known as the same one. */
const UNCLEAR: readonly string[] = ['unreachable', 'unexpected', 'internal'];

export type Said = { made: ImportedCourse } | { refused: string };

/** Asks first, then makes a draft of one file, one at a time. */
export function useRestore() {
  const [asked, setAsked] = useState<CourseBackup | null>(null);
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<Said | null>(null);
  const keys = useRef(new Map<string, string>());

  const restore = async (file: CourseBackup): Promise<void> => {
    const key = keys.current.get(file.id) ?? newId();
    keys.current.set(file.id, key);
    setBusy(true);
    const end = await restoreFile(file, key);
    if (end.ok || !UNCLEAR.includes(end.code)) {
      keys.current.delete(file.id);
    }
    setBusy(false);
    setAsked(null);
    setSaid(end.ok ? { made: end.made } : { refused: notRestored(end.code, end.limit) });
  };
  return {
    asked,
    busy,
    said,
    ask: (file: CourseBackup) => {
      setSaid(null);
      setAsked(file);
    },
    close: () => setAsked(null),
    confirm: () => {
      if (asked && !busy) {
        void restore(asked);
      }
    },
  };
}
export type Restoring = ReturnType<typeof useRestore>;
