import { ContentUrl, embedAddress, isEmbedCode } from '@open-lms/contracts';
import { filledIn, pageOf, type Filled } from '../../_form/link-shown';
import { isVideo, isVideoFile } from '../../_form/video-page';
import { withScheme } from '../../_form/whole-address';
import { isVideoPage } from '../../../../../_ui/embed-address';
import { addressName, EMPTY_ITEM, type ItemValues } from '../item-form';
import { ADDRESS_ERRORS as E, SETTINGS_TEXT as T } from './add-copy';
import type { LinkedKind } from './choices';

export type Format = 'link' | 'embed';

/** The ways the first field offers. A video can be a file too, which is sent and not typed. */
export type Way = Format | 'upload';

/** What was typed for a new lesson, and what the author chose about it. */
export interface Adding {
  kind: LinkedKind;
  format: Format;
  filled: Filled<ItemValues>;
  /** The author said where it opens, so no address changes that. */
  isPlaceChosen: boolean;
  /** Whether the link is that of a video file. Null: its name tells. */
  isFile: boolean | null;
}

/** The page of an address, with or without its https://. */
const wholePageOf = ({ values }: Filled<ItemValues>): string => pageOf(withScheme(values.url));

const activityOf = (kind: LinkedKind): ItemValues['activity'] => (kind === 'link' ? 'page' : kind);

export const startOf = (kind: LinkedKind, format: Format = 'link'): Adding => ({
  kind,
  format,
  filled: { values: { ...EMPTY_ITEM, activity: activityOf(kind) } },
  isPlaceChosen: false,
  isFile: null,
});

/** A paste says what it is, whichever of the two was asked for. */
function formatOf(filled: Filled<ItemValues>, typed: string, now: Format): Format {
  if (filled.embed || isEmbedCode(typed)) {
    return 'embed';
  }
  return ContentUrl.safeParse(withScheme(typed).trim()).success ? 'link' : now;
}

export function typedIn(was: Adding, change: Partial<ItemValues>): Adding {
  const filled = filledIn(was.filled, change);
  const { url, openIn } = change;
  return {
    ...was,
    filled,
    // It was said of the link that was there.
    isFile: wholePageOf(filled) === wholePageOf(was.filled) ? was.isFile : null,
    format: url === undefined ? was.format : formatOf(filled, url, was.format),
    isPlaceChosen: was.isPlaceChosen || openIn !== undefined,
  };
}

/** Another kind of lesson. What was typed stays; what it may use is asked again. */
export const asKind = (was: Adding, kind: LinkedKind): Adding =>
  was.kind === kind
    ? was
    : { ...typedIn(was, { activity: activityOf(kind), mayRecord: false }), kind, isFile: null };

/** The code an address came from, as far as it was kept. */
const codeOf = (url: string): string =>
  `<iframe src="${url.replace(/&/g, '&amp;').replace(/"/g, '&quot;')}"></iframe>`;

/** What to put back when the author returns to the way of adding that is open now. */
export const setAside = ({ filled: { values, embed } }: Adding): string =>
  embed ? codeOf(values.url) : values.url;

export const switchedTo = (was: Adding, format: Format, url: string): Adding => ({
  ...typedIn(was, { url }),
  format,
});

/** Whether its author may say that the link is that of a file: not of a page known to be one. */
export function canBeFile({ kind, filled }: Adding): boolean {
  const url = ContentUrl.safeParse(filled.values.url.trim()).data;
  return kind === 'video' && !filled.embed && url !== undefined && !isVideoPage(url);
}

export const isFileOf = (adding: Adding): boolean =>
  canBeFile(adding) && (adding.isFile ?? isVideoFile(adding.filled.values.url));

/** The same lesson, its address made whole. Nothing that was chosen about it changes. */
export function completed(adding: Adding): Adding {
  const { values, embed } = adding.filled;
  return { ...adding, filled: { values: { ...values, url: withScheme(values.url) }, embed } };
}

/** The lesson as it goes in: a video file plays here, and a video that can be shown is. */
export function shownOf(adding: Adding): ItemValues {
  const { kind, filled, isPlaceChosen } = adding;
  const { values, embed } = filled;
  if (isFileOf(adding)) {
    return { ...values, kind: 'video' };
  }
  const plays = kind === 'video' && !isPlaceChosen && !embed && isVideo(values.url);
  return plays ? { ...values, openIn: 'frame' } : values;
}

export const isBlank = ({ url, title, description }: ItemValues): boolean =>
  [url, title, description].every((typed) => typed.trim() === '');

/** What is wrong with the address, in words for what was asked. `otherwise` where those are none. */
export function addressError(adding: Adding, otherwise: string): string {
  const url = adding.filled.values.url.trim();
  if (url === '') {
    return E[adding.format];
  }
  if (isEmbedCode(url)) {
    return embedAddress(url) === undefined ? E.code : otherwise;
  }
  if (withScheme(url) !== url) {
    // The https:// is not what is missing.
    return otherwise;
  }
  const isBare = !/^[a-z][a-z\d+.-]*:\/\//i.test(url) && URL.canParse(`https://${url}`);
  return isBare ? E.scheme : otherwise;
}

/** The name learners see: what was typed, else the address. */
export const nameOfNew = ({ title, url }: ItemValues): string =>
  title.trim() || (isEmbedCode(url) ? '' : addressName(url));

export function settingsText({ kind, openIn, completionRule, percent }: ItemValues): string {
  if (kind === 'video') {
    return T.file(percent.trim() || '0');
  }
  if (openIn === 'frame') {
    return `${T.frame} ${T.onConfirm}`;
  }
  return `${T.tab} ${completionRule === 'on_open' ? T.onOpen : T.onConfirm}`;
}
