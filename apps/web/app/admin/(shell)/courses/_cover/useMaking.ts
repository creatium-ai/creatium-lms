'use client';

import type { MadePicture, MadePictureProblem, PictureBody } from '@open-lms/contracts';
import { useEffect, useRef, useState } from 'react';
import { isPageOld } from '../../../../_update/old-page';
import { askPictureAction, makePictureAction } from '../_actions/actions';
import type { MakingAnswer } from '../_actions/made-picture';

export const ASK_EVERY_MS = 4000;
/** Some more than the API gives a picture, after which it says so itself. */
const MOST_ASKS = 60;

export interface Making {
  isMaking: boolean;
  /** Only this page can receive the preview it requested. */
  waitsForPreview: boolean;
  /** What came of the last one. Null: there was none here, or it is on its way. */
  answer: 'made' | 'preview' | 'missingOrder' | 'busy' | 'noPreview' | MadePictureProblem | null;
  start: () => void;
  /** The person chose another picture, so this one is no longer waited for. */
  drop: () => void;
}

type State = Pick<Making, 'isMaking' | 'answer'> & { orderId?: string; requesting?: boolean };
const expectsPreview = (state: State) => Boolean(state.requesting || state.orderId);
const LOST = { kind: 'making' } as const;

function scheduleAsk(ask: () => Promise<void>) {
  return setTimeout(() => {
    if (!isPageOld()) {
      void ask();
    }
  }, ASK_EVERY_MS);
}

/** Asks how the picture is going, until there is something to say. */
function useAsking(
  courseId: string,
  { isMaking, requesting, orderId }: State,
  onEnd: (answer: MakingAnswer) => void,
) {
  const end = useRef(onEnd);
  useEffect(() => {
    end.current = onEnd;
  });
  useEffect(() => {
    if (!isMaking || requesting) {
      return undefined;
    }
    let asks = 0;
    let timer: ReturnType<typeof setTimeout>;
    let isOver = false;
    const ask = async () => {
      asks += 1;
      const answer = await (
        orderId ? askPictureAction(courseId, orderId) : askPictureAction(courseId)
      ).catch((): MakingAnswer => LOST);
      if (isOver) {
        return;
      }
      if (answer.kind !== 'making') {
        end.current(answer);
      } else if (asks >= MOST_ASKS) {
        end.current({ kind: 'noPreview' });
      } else {
        timer = scheduleAsk(ask);
      }
    };
    timer = scheduleAsk(ask);
    return () => {
      isOver = true;
      clearTimeout(timer);
    };
  }, [courseId, isMaking, requesting, orderId]);
}

function handleAnswer(
  setState: (state: State) => void,
  previous: string | null | undefined,
  onMade: (coverVersion: string) => void,
  onPreview?: (picture: PictureBody) => void,
): (answer: MakingAnswer) => void {
  return (answer: MakingAnswer) => {
    if (answer.kind === 'making') {
      setState({
        isMaking: true,
        answer: null,
        ...(answer.orderId ? { orderId: answer.orderId } : {}),
      });
    } else if (answer.kind === 'preview') {
      setState({ isMaking: false, answer: 'preview' });
      onPreview?.(answer.picture);
    } else if (answer.kind === 'made' && answer.coverVersion === previous) {
      setState({ isMaking: false, answer: 'noPreview' });
    } else if (answer.kind === 'made') {
      setState({ isMaking: false, answer: 'made' });
      onMade(answer.coverVersion);
    } else {
      const message = answer.kind === 'failed' ? answer.problem : answer.kind;
      setState({ isMaking: false, answer: message });
    }
  };
}

/** Has a picture made for a saved course. Null where that is not offered. */
export function useMaking(
  courseId: string,
  initial: MadePicture | null,
  onMade: (coverVersion: string) => void,
  onPreview?: (picture: PictureBody) => void,
  previous?: string | null,
): Making | null {
  const [state, setState] = useState<State>({
    isMaking: initial?.state === 'making',
    orderId: initial?.orderId,
    answer: null,
  });
  const turn = useRef(0);
  const end = handleAnswer(setState, previous, onMade, onPreview);
  useAsking(courseId, state, end);
  const start = async () => {
    turn.current += 1;
    const mine = turn.current;
    setState({ isMaking: true, answer: null, requesting: true });
    const answer = await makePictureAction(courseId).catch((): MakingAnswer => LOST);
    if (mine === turn.current) {
      // Without the order id, a course-wide poll might mistake an older cover for this preview.
      if (answer.kind === 'making' && !answer.orderId) {
        setState({ isMaking: false, answer: 'missingOrder' });
      } else {
        end(answer);
      }
    }
  };
  const drop = () => {
    turn.current += 1;
    setState({ isMaking: false, answer: null });
  };
  return initial?.available || state.isMaking
    ? { ...state, waitsForPreview: expectsPreview(state), start: () => void start(), drop }
    : null;
}
