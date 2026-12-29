import {
  CAPTION_LANGUAGES,
  captionsLineOf,
  isCaptionsEnd,
  type CaptionLanguage,
} from '@open-lms/contracts';
import { refusalText } from '../_upload/upload-copy';

export const languageName = (language: CaptionLanguage): string => CAPTION_LANGUAGES[language].name;

const TOO_LARGE =
  'This file is over 1 MB. Captions are only text, so it may be another kind of file.';
const NOT_CAPTIONS = 'This is not a captions file. Choose a .vtt or .srt file, saved as UTF-8.';

export const CAPTIONS_COPY = {
  title: 'Captions',
  shared: 'Caption changes apply to every course that uses this video, including copies.',
  none: 'No captions yet',
  add: 'Add captions',
  languages: 'Languages',
  language: 'Language',
  choose: 'Choose a language',
  search: 'Search languages',
  file: 'Captions file',
  hint: 'VTT or SRT, up to 1 MB.',
  drop: 'Drag a file here',
  chooseFile: 'Choose a file',
  noLanguage: 'Choose a language.',
  noFile: 'Choose a file.',
  saved: 'Saved',
  replace: 'Replace',
  remove: 'Remove',
  removeBody: 'Learners can no longer turn them on.',
  keep: 'Keep them',
  full: 'This video has captions in 10 languages, which is the most it can have.',
  unread: 'The captions could not be read. Try again in a moment.',
  notThere: 'No answer came back. The list shows what the video has now.',
  eitherFile:
    'No answer came back, so the video may have the old file or the new one. Choose the file again to be sure.',
  // The list says which languages there are, not whose file each one has.
  listed: (language: string): string =>
    `${language} is in the list, but no answer came back, so the file may not be yours. Choose it again in its row to be sure.`,
  unknown: 'No answer came back, so whether this was saved is not known. Reload to see.',
} as const;

export const FILE_MESSAGES = { size: () => TOO_LARGE, type: () => NOT_CAPTIONS };

export const removeTitle = (language: CaptionLanguage): string =>
  `Remove the captions in ${languageName(language)}?`;

const DONE = { added: 'added', replaced: 'replaced', removed: 'removed' } as const;
export type Change = keyof typeof DONE;
export const doneText = (language: CaptionLanguage, change: Change): string =>
  `${languageName(language)} ${DONE[change]}.`;

export const timingWarning = (line: number): string =>
  `Line ${line} starts past the estimated end of the video.`;

const MOVED: Readonly<Record<Change, (name: string) => string>> = {
  added: (name) =>
    `Captions in ${name} were added after you opened this page, so your file was not saved. To use yours instead, press Replace in the list.`,
  replaced: (name) =>
    `The captions in ${name} were changed or removed after you opened this page, so your file was not saved. The list shows what is there now.`,
  removed: (name) =>
    `The captions in ${name} were changed after you opened this page, so they were not removed. Remove them again if you still want to.`,
};
/** They are no longer those the author saw. Whose change it was is not known. */
export const movedText = (language: CaptionLanguage, change: Change): string =>
  MOVED[change](languageName(language));

/** The same when no answer came back for a file sent before: it may be the one there now. */
export const perhapsOwnText = (language: CaptionLanguage, change: Change): string => {
  const now = `${languageName(language)} has another file now, which may be yours, as no answer came back the last time.`;
  return change === 'removed'
    ? `${now} It was not removed. Remove it again if you still want to.`
    : `${now} This one was not saved. Choose it again in its row to put it there.`;
};

const REFUSALS: Readonly<Record<string, string>> = {
  payload_too_large: TOO_LARGE,
  validation_failed: NOT_CAPTIONS,
  conflict: CAPTIONS_COPY.full,
  not_found: 'This video or its captions are no longer there. Reload the page.',
};

export interface CaptionsProblem {
  code: string;
  /** What the API refused, by its place in the request. */
  paths?: readonly string[];
  limit?: number;
}

export const isMoved = ({ code, paths }: CaptionsProblem): boolean =>
  code === 'conflict' && paths?.includes('savedAt') === true;

/** Why it was refused, in words of our own. A wrong line is named: it can be put right by hand. */
export function problemText({ code, paths = [], limit }: CaptionsProblem): string {
  const line = paths.map(captionsLineOf).find((found) => found !== undefined);
  if (code === 'validation_failed' && line !== undefined) {
    return paths.some(isCaptionsEnd)
      ? `The caption on line ${line} has to end after it starts. Correct its times, then choose the file again.`
      : `Line ${line} of this file is not right. Correct it, then choose the file again.`;
  }
  return Object.hasOwn(REFUSALS, code) ? (REFUSALS[code] ?? '') : refusalText(code, limit);
}
