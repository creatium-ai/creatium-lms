'use client';

import type { MadePicture, MadePictureProblem } from '@open-lms/contracts';
import { useEffect, useRef, useState } from 'react';
import { askPictureAction, makePictureAction } from '../_actions/actions';
import type { MakingAnswer } from '../_actions/made-picture';

export const ASK_EVERY_MS = 4000;
/** Some more than the API gives a picture, after which it says so itself. */
const MOST_ASKS = 60;

export interface Making {
  isMaking: boolean;
  /** What came of the last one. Null: there was none here, or it is on its way. */
  answer: 'made' | MadePictureProblem | null;
  start: () => void;
  /** The person chose another picture, so this one is no longer waited for. */
  drop: () => void;
}

type State = Pick<Making, 'isMaking' | 'answer'>;
const LOST = { kind: 'making' } as const;

/** Asks how the picture is going, until there is something to say. */
function useAsking(courseId: string, isMaking: boolean, onEnd: (answer: MakingAnswer) => void) {
  const end = useRef(onEnd);
  useEffect(() => {
    end.current = onEnd;
  });
  useEffect(() => {
    if (!isMaking) {
      return undefined;
    }
    let asks = 0;
    let timer: ReturnType<typeof setTimeout>;
    let isOver = false;
    const ask = async () => {
      asks += 1;
      const answer = await askPictureAction(courseId).catch((): MakingAnswer => LOST);
      if (isOver) {
        return;
      }
      if (answer.kind !== 'making') {
        end.current(answer);
      } else if (asks >= MOST_ASKS) {
        end.current({ kind: 'failed', problem: 'unreachable' });
      } else {
        timer = setTimeout(() => void ask(), ASK_EVERY_MS);
      }
    };
    timer = setTimeout(() => void ask(), ASK_EVERY_MS);
    return () => {
      isOver = true;
      clearTimeout(timer);
    };
  }, [courseId, isMaking]);
}

/** Has a picture made for a saved course. Null where that is not offered. */
export function useMaking(
  courseId: string,
  initial: MadePicture | null,
  onMade: (coverVersion: string) => void,
): Making | null {
  const [state, setState] = useState<State>({
    isMaking: initial?.state === 'making',
    answer: null,
  });
  const turn = useRef(0);
  const end = (answer: MakingAnswer) => {
    if (answer.kind === 'made') {
      setState({ isMaking: false, answer: 'made' });
      onMade(answer.coverVersion);
    } else if (answer.kind === 'failed') {
      setState({ isMaking: false, answer: answer.problem });
    }
  };
  useAsking(courseId, state.isMaking, end);
  const start = async () => {
    turn.current += 1;
    const mine = turn.current;
    setState({ isMaking: true, answer: null });
    const answer = await makePictureAction(courseId).catch((): MakingAnswer => LOST);
    if (mine === turn.current) {
      end(answer);
    }
  };
  const drop = () => {
    turn.current += 1;
    setState({ isMaking: false, answer: null });
  };
  return initial?.available || state.isMaking
    ? { ...state, start: () => void start(), drop }
    : null;
}
