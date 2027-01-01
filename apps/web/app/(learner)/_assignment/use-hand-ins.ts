'use client';

import type {
  HandedInWork,
  HandInFile,
  HandInWay,
  HandInWorkBody,
  MyHandIns,
} from '@open-lms/contracts';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useHasLeft } from '../../_ui/useHasLeft';
import { readHandIns, sendHandIn } from '../_client/hand-ins';
import { isTransient, type ClientResult } from '../_client/learner-api';
import type { LivePlayable } from '../_course/use-course';
import type { Trouble } from './copy';
import { useTypedWork, type TypedWork } from './typed-work';
import { useWorkFiles } from './use-work-files';
import { checkWork, type WorkDraft } from './work-draft';

const CONFLICT = 'conflict';

/** What was handed in so far. Undefined until it is read, and null when it could not be. */
function useMine(attemptId: string, fail: LivePlayable['fail'], { isUnsent, compare }: TypedWork) {
  const [mine, setMine] = useState<MyHandIns | null>();
  const hasLeft = useHasLeft();
  /** Shows an answer. False for one that may come through on another try. */
  const show = useCallback(
    (answer: ClientResult<MyHandIns>): boolean => {
      if (hasLeft.current) {
        return true;
      }
      if (answer.ok) {
        setMine(answer.data);
        compare(answer.data);
        return true;
      }
      if (isTransient(answer.failure) || answer.failure.code === CONFLICT) {
        return false;
      }
      fail(isUnsent() ? { ...answer.failure, unsaved: true } : answer.failure);
      return true;
    },
    [fail, hasLeft, isUnsent, compare],
  );
  const read = useCallback(async () => {
    setMine((now) => now ?? undefined);
    if (!show(await readHandIns(attemptId))) {
      setMine((now) => now ?? null);
    }
  }, [attemptId, show]);
  useEffect(() => void read(), [read]);
  return { mine, show, read };
}

/**
 * The same id goes with the same work until the server has answered, so a press after a lost
 * answer adds nothing. After an answer it is forgotten: the same link can then be handed in again.
 */
function usePress(attemptId: string) {
  const last = useRef<{ id: string; work: string } | null>(null);
  const idOf = (sent: Omit<HandInWorkBody, 'id'>): string => {
    const written = JSON.stringify(sent);
    if (last.current?.work !== written) {
      last.current = { id: crypto.randomUUID(), work: written };
    }
    return last.current.id;
  };
  return async (
    work: HandedInWork,
    files: readonly HandInFile[],
  ): Promise<ClientResult<MyHandIns>> => {
    const sent = { work, ...(files.length > 0 && { files: files.map(({ id }) => id) }) };
    const answer = await sendHandIn(attemptId, { id: idOf(sent), ...sent });
    if (answer.ok || !isTransient(answer.failure)) {
      last.current = null;
    }
    return answer;
  };
}

interface Task {
  accepts: readonly HandInWay[];
  /** Files can come beside them. */
  files?: boolean;
  /** Reads what is asked for again: its author may have changed it. */
  readTask: () => void;
}

/** What is typed, in a way that is still taken. */
const takenAs = (draft: WorkDraft, accepts: readonly HandInWay[]): WorkDraft =>
  accepts.includes(draft.way) ? draft : { ...draft, way: accepts[0] ?? 'text' };

interface Settling {
  show: (answer: ClientResult<MyHandIns>) => boolean;
  read: () => Promise<void>;
  readTask: () => void;
  /** After the work is there. */
  landed: () => Promise<void>;
  setTrouble: (trouble: Trouble) => void;
}

/** What becomes of the page once a press was answered. */
const settling =
  ({ show, read, readTask, landed, setTrouble }: Settling) =>
  async (answer: ClientResult<MyHandIns>): Promise<void> => {
    if (answer.ok) {
      show(answer);
      await landed();
    } else if (answer.failure.code === CONFLICT) {
      setTrouble('changed');
      readTask();
      await read();
    } else if (!show(answer)) {
      setTrouble('failed');
    }
  };

/** The work of a learner for one assignment: what is there, what is typed, and handing it in. */
export function useHandIns(attemptId: string, live: LivePlayable, task: Task) {
  const { accepts, readTask } = task;
  const typing = useTypedWork(attemptId);
  const { mine, show, read } = useMine(attemptId, live.fail, typing);
  const files = useWorkFiles(attemptId, { kept: (task.files && mine?.files) || [], show });
  const draft = takenAs(typing.typed, accepts);
  const [trouble, setTrouble] = useState<Trouble | null>(null);
  const [isSending, setSending] = useState(false);
  const busy = useRef(false);
  const press = usePress(attemptId);
  const change = (next: Partial<WorkDraft>) => {
    setTrouble(null);
    typing.write(next);
  };
  const landed = async (): Promise<void> => {
    typing.landed();
    await live.refresh();
  };
  const settle = settling({ show, read, readTask, landed, setTrouble });
  const send = async (): Promise<void> => {
    const checked = checkWork(draft);
    setTrouble(checked.ok ? null : checked.trouble);
    if (!checked.ok || busy.current || files.isBusy) {
      return;
    }
    busy.current = true;
    setSending(true);
    await settle(await press(checked.work, files.kept));
    busy.current = false;
    setSending(false);
  };
  const { handedIn } = typing;
  return { mine, read, show, draft, change, files, trouble, isSending, handedIn, send };
}

export type HandIns = ReturnType<typeof useHandIns>;
