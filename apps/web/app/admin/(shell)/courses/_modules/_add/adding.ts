import { ContentUrl, embedAddress, isEmbedCode } from '@open-lms/contracts';
import { filledIn, isOtherSite, pageOf, type Filled } from '../../_form/link-shown';
import { isVideo, isVideoFile } from '../../_form/video-page';
import { isVideoPage } from '../../../../../_ui/embed-address';
import { addressName, EMPTY_ITEM, type ItemValues } from '../item-form';
import { ADDRESS_ERRORS as E, SETTINGS_TEXT as T } from './add-copy';
import type { LinkedKind } from './choices';

export type Format = 'link' | 'embed';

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

const activityOf = (kind: LinkedKind): ItemValues['activity'] => (kind === 'link' ? 'page' : kind);

/** A coach and a roleplay are talked to, so they start with the microphone. The browser still asks. */
const isSpoken = (kind: LinkedKind): boolean => kind === 'coach' || kind === 'roleplay';

export const startOf = (kind: LinkedKind, format: Format = 'link'): Adding => ({
  kind,
  format,
  filled: {
    values: { ...EMPTY_ITEM, activity: activityOf(kind), mayRecord: isSpoken(kind) },
  },
  isPlaceChosen: false,
  isFile: null,
});

/** A paste says what it is, whichever of the two was asked for. */
function formatOf(filled: Filled<ItemValues>, typed: string, now: Format): Format {
  if (filled.embed || isEmbedCode(typed)) {
    return 'embed';
  }
  return ContentUrl.safeParse(typed.trim()).success ? 'link' : now;
}

/** What was said of the microphone was about one site. At another it starts as its kind does. */
function filledFor({ kind, filled: was }: Adding, change: Partial<ItemValues>) {
  const filled = filledIn(was, change);
  const { url } = filled.values;
  return change.mayRecord === undefined && isOtherSite(was.values.url, url)
    ? { ...filled, values: { ...filled.values, mayRecord: isSpoken(kind) } }
    : filled;
}

export function typedIn(was: Adding, change: Partial<ItemValues>): Adding {
  const filled = filledFor(was, change);
  const { url, openIn } = change;
  return {
    ...was,
    filled,
    // It was said of the link that was there.
    isFile: pageOf(filled.values.url) === pageOf(was.filled.values.url) ? was.isFile : null,
    format: url === undefined ? was.format : formatOf(filled, url, was.format),
    isPlaceChosen: was.isPlaceChosen || openIn !== undefined,
  };
}

/** Another kind of lesson. What was typed stays; what it may use starts as that kind does. */
export const asKind = (was: Adding, kind: LinkedKind): Adding =>
  was.kind === kind
    ? was
    : {
        ...typedIn(was, { activity: activityOf(kind), mayRecord: isSpoken(kind) }),
        kind,
        isFile: null,
      };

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
