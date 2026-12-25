'use client';

import { useCallback, useEffect, useState } from 'react';
import { readSurvey, sendSurvey, skipSurvey } from '../_client/survey';
import { answersOf, type Asked, type Given } from './answers';
import type { Trouble } from './copy';

const CONFLICT = 'conflict';

interface State {
  asked: Asked | null;
  given: Given;
  /** How it was closed. It is not asked again after either. */
  end: 'sent' | 'skipped' | null;
  trouble: Trouble | null;
  sending: boolean;
}

export interface Survey extends State {
  answer: (questionId: string, value: string) => void;
  send: () => Promise<void>;
  skip: () => void;
}

const START: State = { asked: null, given: {}, end: null, trouble: null, sending: false };

/** What is asked after the course, read once it is done. A failure to read it shows nothing. */
function useAsked(courseId: string, isDone: boolean, onAsked: (asked: Asked | null) => void): void {
  useEffect(() => {
    if (!isDone) {
      return undefined;
    }
    let left = false;
    void readSurvey(courseId).then((found) => {
      if (!left && found.ok) {
        onAsked(found.data.survey);
      }
    });
    return () => {
      left = true;
    };
  }, [courseId, isDone, onAsked]);
}

/** After a refusal: what is asked now, or nothing any more. */
async function askedNow(courseId: string): Promise<Partial<State>> {
  const now = await readSurvey(courseId);
  return now.ok
    ? { asked: now.data.survey, trouble: 'changed', sending: false }
    : { trouble: 'failed', sending: false };
}

export function useSurvey(courseId: string, isDone: boolean): Survey {
  const [state, setState] = useState(START);
  const put = useCallback((part: Partial<State>) => setState((held) => ({ ...held, ...part })), []);
  useAsked(
    courseId,
    isDone,
    useCallback((asked) => put({ asked }), [put]),
  );
  const { asked, given, sending } = state;
  const send = async (): Promise<void> => {
    if (asked === null || sending) {
      return;
    }
    const answers = answersOf(asked, given);
    if (answers.length === 0) {
      put({ trouble: 'nothing' });
      return;
    }
    put({ sending: true, trouble: null });
    const sent = await sendSurvey(courseId, { withNames: asked.withNames, answers });
    if (sent.ok) {
      put({ end: 'sent', sending: false });
    } else {
      const isChanged = sent.failure.code === CONFLICT;
      put(isChanged ? await askedNow(courseId) : { trouble: 'failed', sending: false });
    }
  };
  const skip = (): void => {
    // Without an answer from the server it is asked again another time, which is no harm.
    void skipSurvey(courseId);
    put({ end: 'skipped' });
  };
  const answer = (questionId: string, value: string): void =>
    setState((held) => ({
      ...held,
      given: { ...held.given, [questionId]: value },
      trouble: null,
    }));
  return { ...state, answer, send, skip };
}
