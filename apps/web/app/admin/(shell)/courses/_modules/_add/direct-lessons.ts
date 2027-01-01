import {
  ContentUrl,
  embedAddress,
  isEmbedCode,
  MAX_MODULE_ITEMS,
  MAX_TITLE_LENGTH,
} from '@open-lms/contracts';
import { isVideo, isVideoFile } from '../../_form/video-page';
import { emptyModule, nextKey, type Draft, type DraftItem } from '../draft';
import { checkItem } from '../item-form';
import { withScheme } from '../../_form/whole-address';
import { addressError, shownOf, startOf, typedIn } from './adding';
import { PRACTICE_LINKS, type LinkedKind } from './choices';

export interface Entry {
  raw: string;
  title: string;
  kind: LinkedKind;
  issue?: string;
}

function infer(url: URL): LinkedKind {
  if (isVideoFile(url.href) || isVideo(url.href)) {
    return 'video';
  }
  const segments = [...url.hostname.split('.'), ...url.pathname.split('/')];
  return (
    PRACTICE_LINKS.find((kind) => segments.includes(kind) || segments.includes(kind + 's')) ??
    'link'
  );
}

/** Give the author a starting name without requesting the web page or copying its query string. */
function nameOf(url: URL): string {
  // Such an address holds only the number of the video, or the word "watch".
  if (isVideo(url.href) && !isVideoFile(url.href)) {
    return /(?:^|\.)vimeo\.com$/.test(url.hostname) ? 'Vimeo video' : 'YouTube video';
  }
  const part = url.pathname.split('/').filter(Boolean).at(-1);
  if (!part || /^[0-9]+$/.test(part)) {
    return url.hostname;
  }
  const words = part
    .replace(/\.(mp4|webm|pdf|html?)$/i, '')
    .replace(/[-_]+/g, ' ')
    .trim();
  if (!words || words.includes('%')) {
    return url.hostname;
  }
  return (words.charAt(0).toUpperCase() + words.slice(1)).slice(0, MAX_TITLE_LENGTH);
}

function describe(raw: string): Entry {
  const address = ContentUrl.safeParse(isEmbedCode(raw) ? embedAddress(raw) : withScheme(raw)).data;
  if (!address) {
    return { raw, title: '', kind: 'link' };
  }
  const url = new URL(address);
  return { raw, title: nameOf(url), kind: infer(url) };
}

export function readEntries(text: string, before: readonly Entry[]): Entry[] {
  const lines = text
    .trim()
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  // Pasting one iframe can take several lines. Never split its attributes into lessons.
  const oneEmbed = isEmbedCode(text.trim()) && /^<iframe\b[^>]*>\s*<\/iframe>$/i.test(text.trim());
  const rows = oneEmbed ? [text.trim()] : lines;
  if (rows.length > MAX_MODULE_ITEMS) {
    return [];
  }
  return rows.map((raw, i) => {
    const previous = before[i];
    return previous?.raw === raw ? previous : describe(raw);
  });
}

/** Each entry follows the same validation, embed parsing and recording defaults as the full form. */
export function checkedEntries(rows: readonly Entry[], draft: Draft, room: number) {
  const accepted: DraftItem[] = [];
  const remaining: Entry[] = [];
  for (const row of rows) {
    if (accepted.length >= room) {
      remaining.push({ ...row, issue: 'No more lessons fit here.' });
      continue;
    }
    const adding = typedIn(startOf(row.kind), { url: withScheme(row.raw), title: row.title });
    const key = nextKey([...draft, { ...emptyModule('links'), items: accepted }]);
    const result = checkItem(shownOf(adding), null, key);
    if (result.ok) {
      accepted.push(result.item);
    } else {
      const { url, title } = result.errors;
      remaining.push({
        ...row,
        issue: url ? addressError(adding, url) : (title ?? 'Check this link.'),
      });
    }
  }
  return { accepted, remaining };
}
