'use client';

import { useCallback, useEffect, useState } from 'react';
import { readSurvey, sendSurvey, skipSurvey } from '../_client/survey';
import { answersOf, answersStillAsked, type Asked, type Given } from './answers';
import type { Trouble } from './copy';

const CONFLICT = 'conflict';

interface State {
  asked: Asked | null;
  given: Given;
  /** How it was closed. It is not asked again after either. */
  end: 'sent' | 'skipped' | null;
  trouble: Trouble | null;
  /** What is on its way to the server. Nothing can be changed until it answers. */
  busy: 'send' | 'skip' | null;
}

export interface Survey extends State {
  answer: (questionId: string, value: string) => void;
  send: () => Promise<void>;
  skip: () => Promise<void>;
}

const START: State = { asked: null, given: {}, end: null, trouble: null, busy: null };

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

type Draft = Pick<State, 'asked' | 'given'>;

/** After a refusal: what is asked now, or nothing any more. */
async function askedNow(courseId: string, draft: Draft): Promise<Partial<State>> {
  const now = await readSurvey(courseId);
  if (!now.ok) {
    return { trouble: 'failed', busy: null };
  }
  const asked = now.data.survey;
  return {
    asked,
    given: answersStillAsked(draft.asked, asked, draft.given),
    trouble: 'changed',
    busy: null,
  };
}

/** Closed only once the server has taken it. */
async function closed(
  courseId: string,
  end: State['end'],
  taken: ReturnType<typeof skipSurvey>,
  draft: Draft,
): Promise<Partial<State>> {
  const answered = await taken;
  if (answered.ok) {
    return { end, busy: null };
  }
  return answered.failure.code === CONFLICT
    ? askedNow(courseId, draft)
    : { trouble: 'failed', busy: null };
}

export function useSurvey(courseId: string, isDone: boolean): Survey {
  const [state, setState] = useState(START);
  const put = useCallback((part: Partial<State>) => setState((held) => ({ ...held, ...part })), []);
  useAsked(
    courseId,
    isDone,
    useCallback((asked) => put({ asked }), [put]),
  );
  const { asked, given, busy } = state;
  const send = async (): Promise<void> => {
    if (asked === null || busy !== null) {
      return;
    }
    const answers = answersOf(asked, given);
    if (answers.length === 0) {
      put({ trouble: 'nothing' });
      return;
    }
    put({ busy: 'send', trouble: null });
    const { withNames, review } = asked;
    const body = { withNames, answers, ...(review === undefined ? {} : { review }) };
    put(await closed(courseId, 'sent', sendSurvey(courseId, body), { asked, given }));
  };
  const skip = async (): Promise<void> => {
    if (busy === null) {
      put({ busy: 'skip', trouble: null });
      put(await closed(courseId, 'skipped', skipSurvey(courseId), { asked, given }));
    }
  };
  const answer = (questionId: string, value: string): void => {
    if (busy === null) {
      setState((held) => ({
        ...held,
        given: { ...held.given, [questionId]: value },
        trouble: null,
      }));
    }
  };
  return { ...state, answer, send, skip };
}
