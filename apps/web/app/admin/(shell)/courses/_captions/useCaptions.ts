'use client';

import { CAPTIONS_MAX_BYTES, type CaptionLanguage } from '@open-lms/contracts';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useFreshAfterLeaving } from '../../../../_ui/useFreshAfterLeaving';
import type { SectionMessage } from '../_course/section-parts';
import { afterLost, isLost } from './after-lost';
import { removeCaptions, sendCaptions, type CaptionsAnswer } from './api';
import { doneText, problemText, type Change } from './captions-copy';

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

const settledBy = (answer: CaptionsAnswer, language: CaptionLanguage, change: Change) =>
  answer.ok
    ? { languages: answer.languages, message: { ok: true, text: doneText(language, change) } }
    : { languages: null, message: { ok: false, text: problemText(answer.problem) } };

/** The captions of one video, whatever page shows them. */
export function useCaptions(videoId: string, found: readonly CaptionLanguage[]): CaptionsDesk {
  const router = useRouter();
  const leaveStale = useFreshAfterLeaving();
  const [languages, setLanguages] = useState(found);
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
    if (settled.languages) {
      setLanguages(settled.languages);
      // Refresh the server list as well, so Back cannot restore an out-of-date picker.
      router.refresh();
    } else if (isLost(answer)) {
      leaveStale();
    }
    setMessage(settled.message);
    return settled.message.ok;
  };
  const send: CaptionsDesk['send'] = (language, file) => {
    const answer =
      file.size > CAPTIONS_MAX_BYTES
        ? Promise.resolve({ ok: false, problem: { code: 'payload_too_large' } } as const)
        : sendCaptions(videoId, language, file);
    return run(language, languages.includes(language) ? 'replaced' : 'added', answer);
  };
  const remove: CaptionsDesk['remove'] = (language) =>
    run(language, 'removed', removeCaptions(videoId, language));
  return { languages, busy, message, send, remove };
}
