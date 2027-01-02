'use client';

import {
  CLOUD_FILE_PROBLEMS,
  HAND_IN_FILE_LIMITS as LIMITS,
  HAND_IN_FILE_TOO_LARGE,
  type HandInFile,
  type MyHandIns,
} from '@open-lms/contracts';
import { useRef, useState } from 'react';
import { refusalText } from '../../admin/(shell)/courses/_lesson-file/refusals';
import { copyHandInFile, dropHandInFile, keepHandInFile } from '../_client/hand-in-files';
import { readHandIns } from '../_client/hand-ins';
import { isTransient, type ClientFailure, type ClientResult } from '../_client/learner-api';
import { FILE_TROUBLE, type FileTrouble } from './copy';

/** What a refusal means for a file. Any other one is about the lesson or the sign-in. */
const WHY: Readonly<Partial<Record<string, FileTrouble>>> = {
  unsupported_file: 'type',
  validation_failed: 'type',
  payload_too_large: 'full',
  company_storage_limit: 'no_room',
  conflict: 'closed',
};

const FROM_DRIVE: ReadonlySet<string> = new Set([...CLOUD_FILE_PROBLEMS, 'provider_unavailable']);

/** Why a file was not taken, in words. Undefined for what the page itself says. */
function reasonOf({ code, paths = [] }: ClientFailure): string | undefined {
  const fromDrive = [...paths, code].find((one) => FROM_DRIVE.has(one));
  if (fromDrive !== undefined) {
    return refusalText({ code: fromDrive });
  }
  const why = paths.includes(HAND_IN_FILE_TOO_LARGE) ? 'size' : WHY[code];
  return why && FILE_TROUBLE[why];
}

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

/** The same file when it is chosen again. */
const fileKey = ({ name, size, lastModified }: File): string =>
  JSON.stringify([name, size, lastModified]);

/**
 * Sends a file. Its id stays the same until the server has answered, so a file whose answer was lost
 * is not kept twice. After an answer it is forgotten: the same file can then be added again.
 */
function useKeep(attemptId: string) {
  const unanswered = useRef(new Map<string, string>());
  return async (file: File): Promise<ClientResult<MyHandIns>> => {
    const key = fileKey(file);
    const id = unanswered.current.get(key) ?? crypto.randomUUID();
    unanswered.current.set(key, id);
    const answer = await keepHandInFile(attemptId, { id, file });
    if (answer.ok || !isTransient(answer.failure)) {
      unanswered.current.delete(key);
    }
    return answer;
  };
}

interface Shown {
  kept: readonly HandInFile[];
  /** Shows an answer. False for one that may come through on another try. */
  show: (answer: ClientResult<MyHandIns>) => boolean;
}

/** Something picked in a drive, with what opens it. */
type Picked = Pick<Parameters<typeof copyHandInFile>[1], 'ticket' | 'fileId'>;

/** A pick works once. So when no answer came, the server is asked whether the file is there. */
async function copied(attemptId: string, picked: Picked): Promise<ClientResult<MyHandIns>> {
  const id = crypto.randomUUID();
  const answer = await copyHandInFile(attemptId, { id, ...picked });
  if (answer.ok || !isTransient(answer.failure) || reasonOf(answer.failure)) {
    return answer;
  }
  const now = await readHandIns(attemptId);
  return now.ok && now.data.files?.some((file) => file.id === id) ? now : answer;
}

/** What the last answer was, in words, where it was no good one. */
function useProblem(show: Shown['show']) {
  const [problem, setProblem] = useState<string | null>(null);
  /** False once one was refused. */
  const settle = (answer: ClientResult<MyHandIns>): boolean => {
    const why = answer.ok ? undefined : reasonOf(answer.failure);
    if (why) {
      setProblem(why);
    } else if (!show(answer)) {
      setProblem(FILE_TROUBLE.failed);
    }
    return answer.ok;
  };
  return { problem, setProblem, settle };
}

/** The files for the next version. The server keeps each as soon as it is chosen. */
export function useWorkFiles(attemptId: string, { kept, show }: Shown) {
  const { problem, setProblem, settle } = useProblem(show);
  const [isBusy, setBusy] = useState(false);
  const keep = useKeep(attemptId);
  const add = async (chosen: readonly File[]): Promise<void> => {
    const wrong = wrongWith(chosen, kept.length);
    setProblem(wrong && FILE_TROUBLE[wrong]);
    if (wrong || isBusy) {
      return;
    }
    setBusy(true);
    for (const file of chosen) {
      if (!settle(await keep(file))) {
        break;
      }
    }
    setBusy(false);
  };
  /** Before the way to a drive, so that nobody signs in for nothing. */
  const hasRoom = (): boolean => {
    const isFull = kept.length >= LIMITS.files;
    setProblem(isFull ? FILE_TROUBLE.too_many : null);
    return !isFull;
  };
  const copy = async ({ ticket, fileId }: Picked): Promise<void> => {
    if (!hasRoom()) {
      return;
    }
    setBusy(true);
    settle(await copied(attemptId, { ticket, fileId }));
    setBusy(false);
  };
  const remove = async ({ id }: HandInFile): Promise<void> => {
    setProblem(null);
    setBusy(true);
    settle(await dropHandInFile(attemptId, id));
    setBusy(false);
  };
  return { kept, problem, isBusy, add, hasRoom, copy, remove };
}

export type WorkFiles = ReturnType<typeof useWorkFiles>;
