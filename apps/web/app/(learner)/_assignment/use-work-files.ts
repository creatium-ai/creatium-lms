'use client';

import {
  HAND_IN_FILE_LIMITS as LIMITS,
  type HandInFile,
  type MyHandIns,
} from '@open-lms/contracts';
import { useState } from 'react';
import { dropHandInFile, keepHandInFile } from '../_client/hand-in-files';
import type { ClientResult } from '../_client/learner-api';
import { FILE_TROUBLE, type FileTrouble } from './copy';

/** What a refusal means for a file. Any other one is about the lesson or the sign-in. */
const WHY: Readonly<Partial<Record<string, FileTrouble>>> = {
  unsupported_file: 'type',
  validation_failed: 'type',
  payload_too_large: 'full',
  company_storage_limit: 'no_room',
  conflict: 'closed',
};

/** What is wrong with the files before any is sent. */
function wrongWith(chosen: readonly File[], kept: number): FileTrouble | null {
  if (kept + chosen.length > LIMITS.files) {
    return 'too_many';
  }
  if (chosen.some(({ size }) => size > LIMITS.fileBytes)) {
    return 'size';
  }
  return chosen.some(({ size }) => size === 0) ? 'type' : null;
}

interface Shown {
  kept: readonly HandInFile[];
  /** Shows an answer. False for one that may come through on another try. */
  show: (answer: ClientResult<MyHandIns>) => boolean;
}

/** The files for the next version. The server keeps each as soon as it is chosen. */
export function useWorkFiles(attemptId: string, { kept, show }: Shown) {
  const [trouble, setTrouble] = useState<FileTrouble | null>(null);
  const [isBusy, setBusy] = useState(false);
  /** False once one was refused. */
  const settle = (answer: ClientResult<MyHandIns>): boolean => {
    const why = answer.ok ? undefined : WHY[answer.failure.code];
    if (why) {
      setTrouble(why);
    } else if (!show(answer)) {
      setTrouble('failed');
    }
    return answer.ok;
  };
  const add = async (chosen: readonly File[]): Promise<void> => {
    const wrong = wrongWith(chosen, kept.length);
    setTrouble(wrong);
    if (wrong || isBusy) {
      return;
    }
    setBusy(true);
    for (const file of chosen) {
      if (!settle(await keepHandInFile(attemptId, file))) {
        break;
      }
    }
    setBusy(false);
  };
  const remove = async ({ id }: HandInFile): Promise<void> => {
    setTrouble(null);
    setBusy(true);
    settle(await dropHandInFile(attemptId, id));
    setBusy(false);
  };
  return { kept, problem: trouble && FILE_TROUBLE[trouble], isBusy, add, remove };
}

export type WorkFiles = ReturnType<typeof useWorkFiles>;
