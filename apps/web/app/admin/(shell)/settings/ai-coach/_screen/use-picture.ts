'use client';

import type { PictureBody } from '@open-lms/contracts';
import { useState } from 'react';
import type { AiCoachView } from '../../../../../_api/ai-coach';
import type { Message } from '../../../brand/_screen/Outcome';
import { shrink } from '../../../brand/_screen/shrink';
import { whyNot } from '../../../brand/_screen/why-not';
import { useLostSaves } from '../../../../_form/useLostSaves';
import { changeCoachPictureAction } from './actions';
import { COPY } from './copy';
import type { Part } from './use-ai-coach';

/** A picture chosen here and not saved. */
interface Picked {
  /** Null: go back to none of our own. */
  body: PictureBody | null;
  /** The version that was shown when it was chosen, however the page changes since. */
  seen: string | null;
  /** Someone else changed it, and the person did not say yet whether that stays. */
  isAsked?: boolean;
}

const addressOf = (body: PictureBody | null): string | null =>
  body && `data:${body.contentType};base64,${body.data}`;

/** The picture in use, the one chosen here, and the one that someone else set meanwhile. */
export function usePicture(saved: AiCoachView, take: (now: AiCoachView) => void) {
  const [picked, setPicked] = useState<Picked>();
  const { lost, lose, forget } = useLostSaves<Picked>();
  const pick = (body: PictureBody | null) =>
    setPicked((before) => ({ body, seen: before ? before.seen : saved.version }));
  const settle = () => {
    setPicked(undefined);
    forget();
  };
  const part = (sent: Picked): Part => ({
    send: async () => {
      const result = await changeCoachPictureAction(sent.body, sent.seen);
      if (result.kind === 'picture_changed') {
        take(result.coach);
        setPicked({ body: sent.body, seen: result.coach.version, isAsked: true });
      }
      return result;
    },
    onLost: () => lose(sent),
  });
  return {
    shown: picked ? addressOf(picked.body) : saved.picture,
    theirs: picked?.isAsked ? { picture: saved.picture, isRemoval: picked.body === null } : null,
    parts: picked ? [part(picked)] : [],
    /** Answers why the file cannot be used, if it cannot. */
    choose: async (file: File): Promise<Message> => {
      const body = await shrink(file, 'coach');
      if (body) {
        pick(body);
        return null;
      }
      return { tone: 'failed', text: COPY[await whyNot(file)] };
    },
    // With none in use, taking back the one just chosen changes nothing.
    remove: () => (saved.picture === null && lost.length === 0 ? settle() : pick(null)),
    settle,
  };
}
