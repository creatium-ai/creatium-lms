import { z } from 'zod';
import { SeenTime } from '../seen-time.js';

/** The largest .vtt or .srt file that is taken. A film of three hours has about a tenth of it. */
export const CAPTIONS_MAX_BYTES = 1024 * 1024;
/** In how many languages one video can have captions. */
export const MAX_CAPTION_LANGUAGES = 10;
/** The file is sent as it is, as the request's body. What it is shows in its text. */
export const CAPTIONS_MEDIA_TYPE = 'application/octet-stream';

/** Each language by its code (BCP 47), in the order of its English name, and what it calls itself. */
export const CAPTION_LANGUAGES = {
  ar: { name: 'Arabic', ownName: 'العربية' },
  bn: { name: 'Bengali', ownName: 'বাংলা' },
  bg: { name: 'Bulgarian', ownName: 'Български' },
  ca: { name: 'Catalan', ownName: 'Català' },
  'zh-Hans': { name: 'Chinese (simplified)', ownName: '简体中文' },
  'zh-Hant': { name: 'Chinese (traditional)', ownName: '繁體中文' },
  hr: { name: 'Croatian', ownName: 'Hrvatski' },
  cs: { name: 'Czech', ownName: 'Čeština' },
  da: { name: 'Danish', ownName: 'Dansk' },
  nl: { name: 'Dutch', ownName: 'Nederlands' },
  en: { name: 'English', ownName: 'English' },
  et: { name: 'Estonian', ownName: 'Eesti' },
  fil: { name: 'Filipino', ownName: 'Filipino' },
  fi: { name: 'Finnish', ownName: 'Suomi' },
  fr: { name: 'French', ownName: 'Français' },
  de: { name: 'German', ownName: 'Deutsch' },
  el: { name: 'Greek', ownName: 'Ελληνικά' },
  gu: { name: 'Gujarati', ownName: 'ગુજરાતી' },
  he: { name: 'Hebrew', ownName: 'עברית' },
  hi: { name: 'Hindi', ownName: 'हिन्दी' },
  hu: { name: 'Hungarian', ownName: 'Magyar' },
  id: { name: 'Indonesian', ownName: 'Bahasa Indonesia' },
  it: { name: 'Italian', ownName: 'Italiano' },
  ja: { name: 'Japanese', ownName: '日本語' },
  kn: { name: 'Kannada', ownName: 'ಕನ್ನಡ' },
  ko: { name: 'Korean', ownName: '한국어' },
  lv: { name: 'Latvian', ownName: 'Latviešu' },
  lt: { name: 'Lithuanian', ownName: 'Lietuvių' },
  ms: { name: 'Malay', ownName: 'Bahasa Melayu' },
  ml: { name: 'Malayalam', ownName: 'മലയാളം' },
  mr: { name: 'Marathi', ownName: 'मराठी' },
  no: { name: 'Norwegian', ownName: 'Norsk' },
  fa: { name: 'Persian', ownName: 'فارسی' },
  pl: { name: 'Polish', ownName: 'Polski' },
  'pt-BR': { name: 'Portuguese (Brazil)', ownName: 'Português (Brasil)' },
  'pt-PT': { name: 'Portuguese (Portugal)', ownName: 'Português (Portugal)' },
  pa: { name: 'Punjabi', ownName: 'ਪੰਜਾਬੀ' },
  ro: { name: 'Romanian', ownName: 'Română' },
  ru: { name: 'Russian', ownName: 'Русский' },
  sr: { name: 'Serbian', ownName: 'Српски' },
  sk: { name: 'Slovak', ownName: 'Slovenčina' },
  sl: { name: 'Slovenian', ownName: 'Slovenščina' },
  es: { name: 'Spanish', ownName: 'Español' },
  sw: { name: 'Swahili', ownName: 'Kiswahili' },
  sv: { name: 'Swedish', ownName: 'Svenska' },
  ta: { name: 'Tamil', ownName: 'தமிழ்' },
  te: { name: 'Telugu', ownName: 'తెలుగు' },
  th: { name: 'Thai', ownName: 'ไทย' },
  tr: { name: 'Turkish', ownName: 'Türkçe' },
  uk: { name: 'Ukrainian', ownName: 'Українська' },
  ur: { name: 'Urdu', ownName: 'اردو' },
  vi: { name: 'Vietnamese', ownName: 'Tiếng Việt' },
} as const;
export type CaptionLanguage = keyof typeof CAPTION_LANGUAGES;

export const CaptionLanguage = z.enum(
  Object.keys(CAPTION_LANGUAGES) as [CaptionLanguage, ...CaptionLanguage[]],
);

/** Captions belong to the uploaded file, so a new file in its place starts without any. */
export const VideoParams = z.object({ videoId: z.guid().toLowerCase() });
export type VideoParams = z.infer<typeof VideoParams>;

export const CaptionsParams = VideoParams.extend({ language: CaptionLanguage });
export type CaptionsParams = z.infer<typeof CaptionsParams>;

/**
 * What the sender saw in that language before the change: its `savedAt`, or `none`. The change is
 * refused when that is no longer so. Left out, nothing is compared.
 */
export const CaptionsSeen = z.strictObject({ savedAt: SeenTime.optional() });
export type CaptionsSeen = z.infer<typeof CaptionsSeen>;

export const CaptionsList = z.object({
  /** Those an uploaded video has captions in, in the order of their English names. */
  languages: z.array(CaptionLanguage),
  /** When the captions in each of them were last saved. */
  savedAt: z.partialRecord(CaptionLanguage, z.iso.datetime()),
});
export type CaptionsList = z.infer<typeof CaptionsList>;

/** The saved list, with the first visible cue that may start after playback ends. */
export const CaptionsUpload = CaptionsList.extend({ warningLine: z.int().positive().optional() });
export type CaptionsUpload = z.infer<typeof CaptionsUpload>;

/** One file of captions: WebVTT, written anew by the LMS from the cues of what was uploaded. */
export const Captions = z.object({ language: CaptionLanguage, vtt: z.string() });
export type Captions = z.infer<typeof Captions>;

const LINE = 'body.line.';

/** Names the line of the file that is not as it should be, as the path of the error's detail. */
export const captionsLinePath = (line: number): string => `${LINE}${line}`;

/** The line such a path names. Undefined for any other path. */
export function captionsLineOf(path: string): number | undefined {
  const line = path.startsWith(LINE) ? Number(path.slice(LINE.length)) : 0;
  return Number.isSafeInteger(line) && line > 0 ? line : undefined;
}

const END = '.end';

/** Sent next to that of its line, when a caption there does not end after it starts. */
export const captionsEndPath = (line: number): string => `${captionsLinePath(line)}${END}`;
export const isCaptionsEnd = (path: string): boolean =>
  path.endsWith(END) && captionsLineOf(path.slice(0, -END.length)) !== undefined;
