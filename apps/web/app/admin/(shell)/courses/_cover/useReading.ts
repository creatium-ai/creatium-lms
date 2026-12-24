'use client';

import type { PictureBody } from '@open-lms/contracts';
import { useRef, useState } from 'react';
import { shrink } from '../../brand/_screen/shrink';

export interface ReadingProps {
  onUpload: (picture: PictureBody) => void;
  /** Called with true while a file is made small enough to send, which a large one takes a while for. */
  onReading?: (isReading: boolean) => void;
}

/** Opens a file, makes it small enough to send, and says what came of it. */
export function useReading({ onUpload, onReading }: ReadingProps) {
  const [answer, setAnswer] = useState<'chosen' | 'unreadable' | null>(null);
  const turn = useRef(0);
  /** What is chosen last counts: a file that is still being read is forgotten. */
  const drop = () => {
    turn.current += 1;
    setAnswer(null);
    onReading?.(false);
  };
  const read = async (file: File) => {
    drop();
    const mine = turn.current;
    onReading?.(true);
    const picture = await shrink(file, 'cover');
    if (mine !== turn.current) {
      return;
    }
    setAnswer(picture ? 'chosen' : 'unreadable');
    if (picture) {
      onUpload(picture);
    }
    onReading?.(false);
  };
  return { answer, read, drop };
}
