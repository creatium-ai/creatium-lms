'use client';

import { CAPTIONS_MAX_BYTES, type CaptionLanguage, type CaptionsList } from '@open-lms/contracts';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import type { SectionMessage } from '../_course/section-parts';
import { afterLost, isLost, type Settled } from './after-lost';
import { removeCaptions, sendCaptions, type CaptionsAnswer } from './api';
import { doneText, isMoved, movedText, problemText, type Change } from './captions-copy';

export interface CaptionsDesk {
  languages: readonly CaptionLanguage[];
  /** The language something is being done to right now. */
  busy: CaptionLanguage | null;
  /** What came of the last change. */
  message: SectionMessage | null;
  /** Both say whether it worked. */
  send: (language: CaptionLanguage, file: File) => Promise<boolean>;
  remove: (language: CaptionLanguage) => Promise<boolean>;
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

function settledBy(answer: CaptionsAnswer, language: CaptionLanguage, change: Change): Settled {
  if (answer.ok) {
    return { list: answer.list, message: { ok: true, text: doneText(language, change) } };
  }
  const isOther = isMoved(answer.problem);
  const text = isOther ? movedText(language, change) : problemText(answer.problem);
  return { list: null, isOld: isOther, message: { ok: false, text } };
}

/** The captions of one video, whatever page shows them. */
export function useCaptions(videoId: string, found: CaptionsList): CaptionsDesk {
  const router = useRouter();
  const [{ languages, savedAt }, setList] = useNewest(found);
  const [busy, setBusy] = useState<CaptionLanguage | null>(null);
  const [message, setMessage] = useState<SectionMessage | null>(null);
  const run = async (language: CaptionLanguage, change: Change, ask: Promise<CaptionsAnswer>) => {
    setBusy(language);
    setMessage(null);
    const answer = await ask;
    const settled = isLost(answer)
      ? await afterLost(videoId, language, change)
      : settledBy(answer, language, change);
    setBusy(null);
    if (settled.list) {
      setList(settled.list);
    }
    if (settled.list || settled.isOld) {
      // Refresh the server list as well, so Back cannot restore an out-of-date picker.
      router.refresh();
    }
    setMessage(settled.message);
    return settled.message.ok;
  };
  const asked = (language: CaptionLanguage) => ({
    videoId,
    language,
    savedAt: savedAt[language] ?? 'none',
  });
  const send: CaptionsDesk['send'] = (language, file) => {
    const answer =
      file.size > CAPTIONS_MAX_BYTES
        ? Promise.resolve({ ok: false, problem: { code: 'payload_too_large' } } as const)
        : sendCaptions(asked(language), file);
    return run(language, languages.includes(language) ? 'replaced' : 'added', answer);
  };
  const remove: CaptionsDesk['remove'] = (language) =>
    run(language, 'removed', removeCaptions(asked(language)));
  return { languages, busy, message, send, remove };
}
