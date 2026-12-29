'use client';

import type { Editor } from '@tiptap/core';
import { useCallback, useState } from 'react';
import { COPY as BRAND_COPY } from '../../brand/_screen/copy';
import { shrink } from '../../brand/_screen/shrink';
import { whyNot, type WhyNot } from '../../brand/_screen/why-not';
import { sendPicture } from './pages-client';
import { putPart } from './put';
import { WRITE_COPY as C } from './write-copy';

const WORDS: Record<WhyNot, string> = {
  unreadable: C.notPicture,
  tooLarge: BRAND_COPY.tooLarge,
};

async function addOne(editor: Editor, file: File): Promise<string | null> {
  const picture = await shrink(file, 'page');
  if (picture === null) {
    return WORDS[await whyNot(file)];
  }
  const answer = await sendPicture(picture);
  if (!answer.ok) {
    return C.notAdded;
  }
  if (!editor.isDestroyed) {
    putPart(editor, { type: 'image', attrs: { pictureId: answer.data.id, alt: '' } });
  }
  return null;
}

/** Puts pictures from the computer in the page: each is made small, kept, and then drawn. */
export function usePictures() {
  const [isAdding, setAdding] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const add = useCallback(async (editor: Editor, files: readonly File[]) => {
    setProblem(null);
    setAdding(true);
    for (const file of files) {
      const trouble = await addOne(editor, file).catch(() => C.notAdded);
      if (trouble !== null) {
        setProblem(trouble);
        break;
      }
    }
    setAdding(false);
  }, []);
  /** Says that a paste had pictures that are not on the page. The next key takes only that away. */
  const leaveOut = useCallback((some: boolean) => {
    setProblem((now) => {
      if (some) {
        return C.leftOut;
      }
      return now === C.leftOut ? null : now;
    });
  }, []);
  const [tableProblem, setTableProblem] = useState<string | null>(null);
  const message = [problem, tableProblem].filter(Boolean).join(' ') || null;
  return { isAdding, problem: message, add, leaveOut, setTableProblem };
}
