import {
  MAX_SESSION_DAYS,
  MAX_SESSION_PLACES,
  type SessionDate,
  type SessionDateInFile,
} from '@open-lms/contracts';
import { oneLine } from '../_modules/draft';
import { DATE_ERRORS as E } from './copy';
import { laterBy, localOf, momentOf } from './zones';

/** What is typed about a date. The times are what the clocks in its zone show. */
export interface DateDraft {
  starts: string;
  ends: string;
  zone: string;
  place: string;
  link: string;
  /** In the company's meeting room, in place of a link. Undefined: not said, as it was. */
  meetingRoom?: boolean;
  places: string;
  leader: string;
}

export const DATE_FIELDS = ['starts', 'ends', 'place', 'link', 'places', 'leader'] as const;
export type DateErrors = Partial<Record<(typeof DATE_FIELDS)[number], string>>;
type Checked = { ok: true; date: SessionDateInFile } | { ok: false; errors: DateErrors };

const HOUR = 60;
const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_LINE = 200;
const MAX_ADDRESS = 2048;

export const emptyDate = (zone: string): DateDraft => ({
  starts: '',
  ends: '',
  zone,
  place: '',
  link: '',
  places: '',
  leader: '',
});

export const draftOfDate = (date: SessionDate): DateDraft => ({
  starts: localOf(date.startsAt, date.timeZone),
  ends: localOf(date.endsAt, date.timeZone),
  zone: date.timeZone,
  place: date.place ?? '',
  link: date.link ?? '',
  meetingRoom: date.meetingRoom,
  places: date.places?.toString() ?? '',
  leader: date.leader ?? '',
});

/** A first start brings an end an hour later along. */
export const changedDate = (now: DateDraft, change: Partial<DateDraft>): DateDraft => ({
  ...now,
  ...change,
  ...(change.starts && now.ends === '' && { ends: laterBy(change.starts, HOUR) }),
});

const isHttps = (link: string): boolean =>
  link.length <= MAX_ADDRESS && URL.canParse(link) && new URL(link).protocol === 'https:';

/** Null for no limit, and undefined for what is no number of places. */
function placesOf(typed: string): number | null | undefined {
  const text = typed.trim();
  if (text === '') {
    return null;
  }
  const count = /^\d{1,5}$/.test(text) ? Number(text) : 0;
  return count >= 1 && count <= MAX_SESSION_PLACES ? count : undefined;
}

function timeErrors(startsAt: string | null, endsAt: string | null, now: number): DateErrors {
  const start = startsAt === null ? 0 : Date.parse(startsAt);
  const lasts = endsAt === null ? 0 : Date.parse(endsAt) - start;
  return {
    ...(start <= now && { starts: E.starts }),
    ...((lasts <= 0 || lasts > MAX_SESSION_DAYS * DAY_MS) && start > now && { ends: E.ends }),
  };
}

interface Words {
  place: string;
  link: string;
  leader: string;
  isInRoom: boolean;
}

function wordErrors({ place, link, leader, isInRoom }: Words): DateErrors {
  return {
    ...((place === '' && link === '' && !isInRoom) || place.length > MAX_LINE
      ? { place: E.place }
      : {}),
    ...(link !== '' && !isHttps(link) && { link: E.link }),
    ...(leader.length > MAX_LINE && { leader: E.leader }),
  };
}

/** A link that was typed before the room was chosen is not sent. */
function wordsOf({ place, leader, link, meetingRoom }: DateDraft): Words {
  const isInRoom = meetingRoom === true;
  const typed = isInRoom ? '' : link.trim();
  return { place: oneLine(place), leader: oneLine(leader), link: typed, isInRoom };
}

const sentWords = ({ place, link, leader }: Words) => ({
  place: place || null,
  link: link || null,
  leader: leader || null,
});

/** The date as it is sent, or everything that is wrong with it at once. */
export function checkDate(draft: DateDraft, now = Date.now()): Checked {
  const { zone, meetingRoom } = draft;
  const [startsAt, endsAt] = [momentOf(draft.starts, zone), momentOf(draft.ends, zone)];
  const words = wordsOf(draft);
  const places = placesOf(draft.places);
  const errors: DateErrors = {
    ...timeErrors(startsAt, endsAt, now),
    ...wordErrors(words),
    ...(places === undefined && { places: E.places }),
  };
  const isRight = Object.keys(errors).length === 0;
  if (!isRight || startsAt === null || endsAt === null || places === undefined) {
    return { ok: false, errors };
  }
  const when = { startsAt, endsAt, timeZone: zone };
  return { ok: true, date: { ...when, places, ...sentWords(words), meetingRoom } };
}
