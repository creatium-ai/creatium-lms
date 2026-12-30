import { LessonPictureParams, MAX_PICTURE_TEXT_LENGTH, PageVideoUrl } from '@open-lms/contracts';
import { SAY } from './messages.js';
import { plainText } from './plain.js';
import { type Node, type Read, refused } from './read.js';
import { type LinkToken } from './scan.js';
import { tokensOf } from './tokens.js';
import { isMedia } from './words.js';

interface Media {
  link: LinkToken;
  /** On more than this version can show, such as a size. They stand right behind it. */
  notes: string[];
}

/** The picture or the video a line holds, when it holds nothing else. */
export function mediaOf(line: string): Media | undefined {
  const { tokens } = tokensOf(line, 0);
  const [link] = tokens;
  if (link?.kind !== 'link' || !isMedia(link)) {
    return undefined;
  }
  const rest = tokens.slice(link.end + 1);
  const notes = rest.flatMap((token) => (token.kind === 'note' ? [token.note] : []));
  return notes.length === rest.length ? { link, notes } : undefined;
}

/** What the contract keeps of it, or why it cannot. */
function pictureOf({ address, label }: LinkToken): Node | string {
  const id = LessonPictureParams.safeParse({ pictureId: address.replace(/^picture:/i, '') });
  const alt = plainText(label);
  if (!/^picture:/i.test(address) || !id.success) {
    return SAY.picture;
  }
  return alt.length > MAX_PICTURE_TEXT_LENGTH
    ? SAY.pictureText
    : { type: 'image', attrs: { pictureId: id.data.pictureId, alt } };
}

function videoOf({ address }: LinkToken): Node | string {
  const url = PageVideoUrl.safeParse(address);
  return url.success ? { type: 'video', attrs: { url: url.data } } : SAY.video;
}

export function readMedia(text: string, line: number): Read {
  const { link, notes } = mediaOf(text) as Media;
  const made = link.before === '!' ? pictureOf(link) : videoOf(link);
  if (typeof made === 'string' || link.hasTitle) {
    return refused(line, typeof made === 'string' ? made : SAY.linkTitle);
  }
  const seen = notes.map((note) => ({ type: 'note', note }));
  return {
    line,
    node: { ...made, ...(notes.length > 0 && { content: seen }) },
    problems: [],
    notes,
  };
}
