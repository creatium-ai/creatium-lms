import type { CaptionLanguage, CaptionsList, SeenTime } from '@open-lms/contracts';
import { useRef } from 'react';
import type { Change } from './captions-copy';

interface LostAsk {
  /** What the author saw before it. */
  savedAt: SeenTime;
  /** It sent a file, so the one that is there now may be the author's own. */
  hadFile: boolean;
}

export interface Seen {
  /** What a change of this language is compared with. */
  of: (language: CaptionLanguage) => SeenTime;
  isPerhapsOwn: (language: CaptionLanguage) => boolean;
  lose: (language: CaptionLanguage, change: Change) => void;
  settle: (language: CaptionLanguage) => void;
}

/**
 * What the author saw of each language. After a lost answer that stays what they saw before it,
 * though the list is read again: only the API can tell whether the file it has now is the one that
 * was sent, or somebody else's.
 */
export function useSeen({ languages, savedAt }: CaptionsList): Seen {
  const lost = useRef(new Map<CaptionLanguage, LostAsk>());
  const of = (language: CaptionLanguage): SeenTime =>
    languages.includes(language)
      ? (lost.current.get(language)?.savedAt ?? savedAt[language] ?? 'none')
      : 'none';
  const isPerhapsOwn = (language: CaptionLanguage) => lost.current.get(language)?.hadFile === true;
  return {
    of,
    isPerhapsOwn,
    lose: (language, change) => {
      const hadFile = change !== 'removed' || isPerhapsOwn(language);
      lost.current.set(language, { savedAt: of(language), hadFile });
    },
    settle: (language) => lost.current.delete(language),
  };
}
