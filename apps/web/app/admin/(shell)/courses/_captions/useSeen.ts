import type { CaptionLanguage, CaptionsList, SeenTime } from '@open-lms/contracts';
import { useRef } from 'react';
import type { Change } from './captions-copy';

/** One language as the page showed it when its question or the file picker was opened. */
export interface SeenCaptions {
  language: CaptionLanguage;
  savedAt: SeenTime;
}

interface LostAsk {
  /** What the author saw before it. */
  savedAt: SeenTime;
  /** It sent a file, so the one that is there now may be the author's own. */
  hadFile: boolean;
}

export interface Seen {
  /** What a change of this language is compared with, as of now. */
  of: (language: CaptionLanguage) => SeenCaptions;
  isPerhapsOwn: (language: CaptionLanguage) => boolean;
  lose: (sent: SeenCaptions, change: Change) => void;
  settle: (language: CaptionLanguage) => void;
}

/**
 * What the author saw of each language. After a lost answer that stays what they saw before it,
 * though the list is read again: only the API can tell whether the file it has now is the one that
 * was sent, or somebody else's.
 */
export function useSeen({ languages, savedAt }: CaptionsList): Seen {
  const lost = useRef(new Map<CaptionLanguage, LostAsk>());
  const of = (language: CaptionLanguage): SeenCaptions => {
    const listed = lost.current.get(language)?.savedAt ?? savedAt[language] ?? 'none';
    return { language, savedAt: languages.includes(language) ? listed : 'none' };
  };
  const isPerhapsOwn = (language: CaptionLanguage) => lost.current.get(language)?.hadFile === true;
  return {
    of,
    isPerhapsOwn,
    lose: ({ language, savedAt: before }, change) => {
      const hadFile = change !== 'removed' || isPerhapsOwn(language);
      lost.current.set(language, { savedAt: before, hadFile });
    },
    settle: (language) => lost.current.delete(language),
  };
}
