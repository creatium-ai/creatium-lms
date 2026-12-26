import { CAPTION_LANGUAGES, CaptionLanguage } from '@open-lms/contracts';

/** One that a newer API knows has no name here yet, so its code stands for it. */
export const languageName = (code: string): string =>
  CaptionLanguage.options.includes(code as CaptionLanguage)
    ? CAPTION_LANGUAGES[code as CaptionLanguage].name
    : code;
