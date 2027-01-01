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

function wordErrors(place: string, link: string, leader: string): DateErrors {
  return {
    ...((place === '' && link === '') || place.length > MAX_LINE ? { place: E.place } : {}),
    ...(link !== '' && !isHttps(link) && { link: E.link }),
    ...(leader.length > MAX_LINE && { leader: E.leader }),
  };
}

/** The date as it is sent, or everything that is wrong with it at once. */
export function checkDate(draft: DateDraft, now = Date.now()): Checked {
  const { zone } = draft;
  const [startsAt, endsAt] = [momentOf(draft.starts, zone), momentOf(draft.ends, zone)];
  const [place, leader, link] = [oneLine(draft.place), oneLine(draft.leader), draft.link.trim()];
  const places = placesOf(draft.places);
  const errors: DateErrors = {
    ...timeErrors(startsAt, endsAt, now),
    ...wordErrors(place, link, leader),
    ...(places === undefined && { places: E.places }),
  };
  const isRight = Object.keys(errors).length === 0;
  if (!isRight || startsAt === null || endsAt === null || places === undefined) {
    return { ok: false, errors };
  }
  const where = { place: place || null, link: link || null, leader: leader || null };
  return { ok: true, date: { startsAt, endsAt, timeZone: zone, places, ...where } };
}
