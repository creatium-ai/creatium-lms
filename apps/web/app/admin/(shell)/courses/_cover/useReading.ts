'use client';

import type { PictureBody } from '@open-lms/contracts';
import { useRef, useState } from 'react';
import { shrink } from '../../brand/_screen/shrink';

export interface Reading {
  /** What came of the last file. Null: there was none, or it is still being read. */
  answer: 'chosen' | 'unreadable' | null;
  /** A file is being made small enough to send, which takes a while for a large one. */
  isReading: boolean;
  read: (file: File) => Promise<void>;
  /** What is chosen last counts: a file that is still being read is forgotten. */
  drop: () => void;
}

/**
 * Opens a file, makes it small enough to send, and says what came of it. It belongs to the whole
 * form, so that saving can wait for it wherever the person has gone meanwhile.
 */
export function useReading(onUpload: (picture: PictureBody) => void): Reading {
  const [state, setState] = useState<Pick<Reading, 'answer' | 'isReading'>>({
    answer: null,
    isReading: false,
  });
  const turn = useRef(0);
  const drop = () => {
    turn.current += 1;
    setState({ answer: null, isReading: false });
  };
  const read = async (file: File) => {
    turn.current += 1;
    const mine = turn.current;
    setState({ answer: null, isReading: true });
    const picture = await shrink(file, 'cover');
    if (mine !== turn.current) {
      return;
    }
    setState({ answer: picture ? 'chosen' : 'unreadable', isReading: false });
    if (picture) {
      onUpload(picture);
    }
  };
  return { ...state, read, drop };
}
