import type { CaptionLanguage, CaptionsList } from '@open-lms/contracts';
import type { SectionMessage } from '../_course/section-parts';
import { readCaptions, type CaptionsAnswer } from './api';
import { CAPTIONS_COPY as C, doneText, languageName, type Change } from './captions-copy';

/** A change that may have been made: nothing came back, or nothing that is an answer of ours. */
export const isLost = (answer: CaptionsAnswer): boolean =>
  !answer.ok && ['unreachable', 'unexpected'].includes(answer.problem.code);

/** What came of a change. */
export interface Settled {
  /** The captions the video has now. Null when no answer said so. */
  list: CaptionsList | null;
  /** The page shows a list that is no longer so. */
  isOld?: boolean;
  message: SectionMessage;
}

/** Asks what the video has now, and says of the change only what that shows. */
export async function afterLost(
  videoId: string,
  language: CaptionLanguage,
  change: Change,
): Promise<Settled> {
  const now = await readCaptions(videoId);
  if (!now.ok) {
    return { list: null, message: { ok: false, text: C.unknown } };
  }
  const { list } = now;
  const isThere = list.languages.includes(language);
  if (isThere === (change === 'removed')) {
    return { list, message: { ok: false, text: C.notThere } };
  }
  return { list, message: messageOf(language, change) };
}

/** What the list shows the change to have come to. */
function messageOf(language: CaptionLanguage, change: Change): SectionMessage {
  if (change === 'removed') {
    return { ok: true, text: doneText(language, change) };
  }
  // It was there before a replacement too, so it being there says nothing of the new file.
  return change === 'replaced'
    ? { ok: false, text: C.eitherFile }
    : { ok: true, text: C.listed(languageName(language)) };
}
