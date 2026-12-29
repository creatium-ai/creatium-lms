'use client';

import { CAPTIONS_MAX_BYTES, type CaptionLanguage, type CaptionsList } from '@open-lms/contracts';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { refreshAfterChange } from '../../../../_update/old-page';
import { useFreshAfterLeaving } from '../../../../_ui/useFreshAfterLeaving';
import type { SectionMessage } from '../_course/section-parts';
import { afterLost, isLost, type Settled } from './after-lost';
import { removeCaptions, sendCaptions, type CaptionsAnswer } from './api';
import {
  doneText,
  isMoved,
  movedText,
  perhapsOwnText,
  problemText,
  timingWarning,
  type Change,
} from './captions-copy';
import { useSeen, type SeenCaptions } from './useSeen';

export interface CaptionsDesk {
  languages: readonly CaptionLanguage[];
  /** When those the video has now were saved, also after an answer was lost. */
  savedAt: CaptionsList['savedAt'];
  /** The language something is being done to right now. */
  busy: CaptionLanguage | null;
  /** What came of the last change. */
  message: SectionMessage | null;
  /** To be taken when a question or the file picker opens: the list can change under it. */
  seen: (language: CaptionLanguage) => SeenCaptions;
  /** All say whether it worked. */
  add: (seen: SeenCaptions, file: File) => Promise<boolean>;
  replace: (seen: SeenCaptions, file: File) => Promise<boolean>;
  remove: (seen: SeenCaptions) => Promise<boolean>;
}

/** The list as the last answer had it, until the page is drawn again with a newer one. */
function useNewest(found: CaptionsList) {
  const [given, setGiven] = useState(found);
  const [list, setList] = useState(found);
  if (given !== found) {
    setGiven(found);
    setList(found);
  }
  return [list, setList] as const;
}

interface Asked {
  language: CaptionLanguage;
  change: Change;
  /** What is there now may be a file the author sent before. */
  isPerhapsOwn: boolean;
}

function settledBy(answer: CaptionsAnswer, { language, change, isPerhapsOwn }: Asked): Settled {
  if (answer.ok) {
    const { warningLine, ...list } = answer.list;
    const done = doneText(language, change);
    const text = warningLine === undefined ? done : `${done} ${timingWarning(warningLine)}`;
    return { list, message: { ok: true, text } };
  }
  if (isMoved(answer.problem)) {
    const text = (isPerhapsOwn ? perhapsOwnText : movedText)(language, change);
    return { list: null, isOld: true, message: { ok: false, text } };
  }
  return { list: null, message: { ok: false, text: problemText(answer.problem) } };
}

interface Ask {
  seen: SeenCaptions;
  change: Change;
}

/** Waits for one change at a time, and keeps what came of it. */
function useChange(videoId: string, found: CaptionsList) {
  const router = useRouter();
  const leaveStale = useFreshAfterLeaving();
  const [list, setList] = useNewest(found);
  const known = useSeen(list);
  const [busy, setBusy] = useState<CaptionLanguage | null>(null);
  const [message, setMessage] = useState<SectionMessage | null>(null);
  const settle = async (answer: CaptionsAnswer, { seen, change }: Ask): Promise<Settled> => {
    const { language } = seen;
    if (isLost(answer)) {
      known.lose(seen, change);
      return afterLost(videoId, language, change);
    }
    const isPerhapsOwn = known.isPerhapsOwn(language);
    const settled = settledBy(answer, { language, change, isPerhapsOwn });
    if (settled.list || settled.isOld) {
      known.settle(language);
    }
    return settled;
  };
  const run = async (asked: Ask, answer: Promise<CaptionsAnswer>): Promise<boolean> => {
    setBusy(asked.seen.language);
    setMessage(null);
    const given = await answer;
    const settled = await settle(given, asked);
    setBusy(null);
    if (settled.list) {
      setList(settled.list);
    }
    if (settled.list || settled.isOld) {
      // Refresh the server list as well, so Back cannot restore an out-of-date picker.
      refreshAfterChange(router);
    } else if (isLost(given)) {
      leaveStale();
    }
    setMessage(settled.message);
    return settled.message.ok;
  };
  return { ...list, seen: known.of, busy, message, run };
}

/** The captions of one video, whatever page shows them. */
export function useCaptions(videoId: string, found: CaptionsList): CaptionsDesk {
  const { run, ...desk } = useChange(videoId, found);
  const send = (change: 'added' | 'replaced') => (seen: SeenCaptions, file: File) => {
    const answer =
      file.size > CAPTIONS_MAX_BYTES
        ? Promise.resolve({ ok: false, problem: { code: 'payload_too_large' } } as const)
        : sendCaptions({ videoId, ...seen }, file);
    return run({ seen, change }, answer);
  };
  return {
    ...desk,
    add: send('added'),
    replace: send('replaced'),
    remove: (seen) => run({ seen, change: 'removed' }, removeCaptions({ videoId, ...seen })),
  };
}
