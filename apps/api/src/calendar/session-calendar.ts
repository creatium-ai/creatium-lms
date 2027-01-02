import { type SessionDateRow } from '@open-lms/db';
import { eventText } from './ics.js';

const ONLINE = 'Online';

/** One date of a classroom session as an .ics file, for someone with a place on it. */
export function sessionCalendar(title: string, date: SessionDateRow, at: Date): string {
  const url = date.link === null ? undefined : new URL(date.link).href;
  return eventText(
    {
      uid: `${date.id}@sessions`,
      revision: date.revision,
      startsAt: date.startsAt,
      endsAt: date.endsAt,
      title,
      place: date.place ?? ONLINE,
      // Not every calendar shows an entry's own link.
      ...(url && { url, description: `Join online: ${url}` }),
    },
    at,
  );
}
