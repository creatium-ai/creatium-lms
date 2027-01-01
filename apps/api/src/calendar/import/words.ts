import { CALENDAR_EVENT_LIMITS, canBeSeen, CoachUrl, cutText } from '@open-lms/contracts';
import { first, textOf, type Properties } from './lines.js';

// A note can be a whole page with the way to join a call. More than this is not looked at.
const LOOKED_AT = 20_000;
const LINE_END = /\r\n?|[\u0085\u2028\u2029]/g;
// eslint-disable-next-line no-control-regex -- what the contract refuses, but for the line feed.
const CONTROLS = /[\u0000-\u0009\u000b-\u001f\u007f-\u009f]/g;
const HALF_CHARACTERS = /\p{Cs}/gu;
/** Google writes a note as HTML. Anything else between these marks is somebody's text. */
const NEW_LINE_TAGS = /<(?:br|\/p|\/div|\/li)\b[^<>]*>/gi;
const TAGS = /<\/?(?:html-blob|strong|span|div|em|li|ol|ul|[abipu])\b[^<>]*>/gi;
const ENTITIES = new Map([
  ['&nbsp;', ' '],
  ['&lt;', '<'],
  ['&gt;', '>'],
  ['&quot;', '"'],
  ['&#39;', "'"],
  ['&amp;', '&'],
]);

const clean = (text: string): string =>
  cutText(text, LOOKED_AT)
    .replaceAll(LINE_END, '\n')
    .replaceAll(CONTROLS, ' ')
    .replaceAll(HALF_CHARACTERS, '');

const withoutTags = (text: string): string =>
  text
    .replaceAll(NEW_LINE_TAGS, '\n')
    .replaceAll(TAGS, '')
    .replaceAll(/&(?:nbsp|lt|gt|quot|#39|amp);/g, (entity) => ENTITIES.get(entity) ?? entity);

const MORE = '…';
/** Cut with a sign that there was more. */
function short(text: string, most: number): string {
  const whole = text.trim();
  return whole.length > most ? `${cutText(whole, most - MORE.length).trim()}${MORE}` : whole;
}

const lineOf = (text: string, most: number): string =>
  short(clean(text).replaceAll(/\s+/g, ' '), most);

/** Where calls are kept: in the address of the event, or at a name of the app that made it. */
const LINKS = ['URL', 'X-GOOGLE-CONFERENCE', 'X-MICROSOFT-SKYPETEAMSMEETINGURL', 'LOCATION'];

function linkOf(event: Properties): string | null {
  for (const name of LINKS) {
    const link = CoachUrl.safeParse(textOf(first(event, name)).trim());
    if (link.success) {
      return link.data;
    }
  }
  return null;
}

export interface FileWords {
  /** Empty when the file gives none. */
  title: string;
  place: string | null;
  link: string | null;
  note: string | null;
}

/** What an event says, as it can stand here. Who made it or takes part is not read. */
export function wordsOf(event: Properties): FileWords {
  const { title, place, note } = CALENDAR_EVENT_LIMITS;
  const at = textOf(first(event, 'LOCATION'));
  const isLink = CoachUrl.safeParse(at.trim()).success;
  const description = withoutTags(clean(textOf(first(event, 'DESCRIPTION'))));
  const name = lineOf(textOf(first(event, 'SUMMARY')), title);
  return {
    title: canBeSeen(name) ? name : '',
    place: isLink ? null : lineOf(at, place) || null,
    link: linkOf(event),
    note: short(description, note) || null,
  };
}
