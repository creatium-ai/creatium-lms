import { useState } from 'react';
import { copyFailed } from '../_copy/course-page';
import { learnerPath } from './model';

/** The address learners open. */
export const learnerLink = (id: string, company: string | null): string =>
  `${window.location.origin}${learnerPath(id, company)}`;

export interface CopyLink {
  text: () => string;
  onCopied: () => void;
  onError: () => void;
}

/** For the button that copies it. Where the browser will not, `refused` says the address instead. */
export function useCopyLink(
  id: string,
  company: string | null,
): { copying: CopyLink; refused: string | null } {
  const [refused, setRefused] = useState<string | null>(null);
  const copying = {
    text: () => learnerLink(id, company),
    onCopied: () => setRefused(null),
    onError: () => setRefused(copyFailed(learnerLink(id, company))),
  };
  return { copying, refused };
}
