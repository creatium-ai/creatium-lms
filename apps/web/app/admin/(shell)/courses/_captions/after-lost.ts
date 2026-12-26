import type { CaptionLanguage } from '@open-lms/contracts';
import type { SectionMessage } from '../_course/section-parts';
import { readCaptions, type CaptionsAnswer } from './api';
import { CAPTIONS_COPY as C, doneText, type Change } from './captions-copy';

/** A change that may have been made: nothing came back, or nothing that is an answer of ours. */
export const isLost = (answer: CaptionsAnswer): boolean =>
  !answer.ok && ['unreachable', 'unexpected'].includes(answer.problem.code);

export interface AfterLost {
  /** Null when the video could not be asked. */
  languages: CaptionLanguage[] | null;
  message: SectionMessage;
}

/** Asks what the video has now, and says of the change only what that shows. */
export async function afterLost(
  videoId: string,
  language: CaptionLanguage,
  change: Change,
): Promise<AfterLost> {
  const now = await readCaptions(videoId);
  if (!now.ok) {
    return { languages: null, message: { ok: false, text: C.unknown } };
  }
  const { languages } = now;
  const isThere = languages.includes(language);
  if (isThere !== (change === 'removed')) {
    const done = { ok: true, text: doneText(language, change) };
    // The language was there before too, so it being there says nothing of the new file.
    return { languages, message: change === 'replaced' ? { ok: false, text: C.eitherFile } : done };
  }
  return { languages, message: { ok: false, text: C.notThere } };
}
