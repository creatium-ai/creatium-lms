'use client';

import type {
  AnswerQuestionResponse,
  AnswerShown,
  GivenAnswer,
  MyQuestions,
  RunningTry,
} from '@open-lms/contracts';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useHasLeft } from '../../_ui/useHasLeft';
import { isTransient, type ClientFailure, type ClientResult } from '../_client/learner-api';
import { beginQuestions, readQuestions, sendAnswer } from '../_client/questions';
import type { LivePlayable } from '../_course/use-course';
import type { Trouble } from './copy';

const CONFLICT = 'conflict';

/** A question that was just answered, with what was right. */
export interface Answered {
  asked: RunningTry;
  given: GivenAnswer;
  shown: AnswerShown;
}

/** Where the learner is. Undefined until it is read, and null when it could not be. */
function useMine(attemptId: string, fail: LivePlayable['fail']) {
  const [mine, setMine] = useState<MyQuestions | null>();
  const hasLeft = useHasLeft();
  const read = useCallback(async () => {
    setMine((now) => now ?? undefined);
    const answer = await readQuestions(attemptId);
    if (hasLeft.current) {
      return;
    }
    if (answer.ok) {
      setMine(answer.data);
      return;
    }
    setMine((now) => now ?? null);
    if (!isTransient(answer.failure) && answer.failure.code !== CONFLICT) {
      fail(answer.failure);
    }
  }, [attemptId, fail, hasLeft]);
  useEffect(() => void read(), [read]);
  return { mine, setMine, read, hasLeft };
}

/** One press at a time, and what came of it. */
function usePress(onRefused: (failure: ClientFailure) => Promise<Trouble | null>) {
  const [trouble, setTrouble] = useState<Trouble | null>(null);
  const [isBusy, setBusy] = useState(false);
  const busy = useRef(false);
  const press = async <T>(
    call: () => Promise<ClientResult<T>>,
    onDone: (data: T) => void | Promise<void>,
  ): Promise<void> => {
    if (busy.current) {
      return;
    }
    busy.current = true;
    setBusy(true);
    setTrouble(null);
    const answer = await call();
    await (answer.ok ? onDone(answer.data) : onRefused(answer.failure).then(setTrouble));
    busy.current = false;
    setBusy(false);
  };
  return { trouble, setTrouble, isBusy, press };
}

/** What a refusal means here. One that means the lesson is closed goes to the page around it. */
const meaning =
  (read: () => Promise<void>, fail: LivePlayable['fail']) =>
  async (failure: ClientFailure): Promise<Trouble | null> => {
    if (failure.code === CONFLICT) {
      await read();
      return 'changed';
    }
    if (isTransient(failure)) {
      return 'failed';
    }
    fail(failure);
    return null;
  };

/** The questions of one lesson: where the learner is, and the one thing to do next. */
export function useQuestions(attemptId: string, live: LivePlayable) {
  const { mine, setMine, read, hasLeft } = useMine(attemptId, live.fail);
  const [answered, setAnswered] = useState<Answered | null>(null);
  const { trouble, setTrouble, isBusy, press } = usePress(meaning(read, live.fail));
  const begin = () => press(() => beginQuestions(attemptId), setMine);
  const keep = async (
    asked: RunningTry,
    given: GivenAnswer,
    { shown, ...now }: AnswerQuestionResponse,
  ): Promise<void> => {
    if (hasLeft.current) {
      return;
    }
    setMine(now);
    setAnswered(shown && { asked, given, shown });
    if (now.running === null) {
      // The last answer ends the try, and can finish the lesson.
      await live.refresh();
    }
  };
  const answer = (asked: RunningTry, given: GivenAnswer | null): void => {
    if (given === null) {
      setTrouble('nothing');
      return;
    }
    const body = { place: asked.place, answer: given };
    void press(
      () => sendAnswer(attemptId, asked.tryId, body),
      (data) => keep(asked, given, data),
    );
  };
  return {
    ...{ mine, read, answered, trouble, isBusy, answer },
    begin: () => void begin(),
    goOn: () => setAnswered(null),
    typing: () => setTrouble(null),
  };
}

export type Questions = ReturnType<typeof useQuestions>;
