import { CALENDAR_FILE_TYPE } from '@open-lms/contracts';
import {
  calendarOwner,
  eventsForCalendar,
  listDueCourses,
  type CalendarOwner,
  type Database,
} from '@open-lms/db';
import { type Response } from 'express';
import { z } from 'zod';
import { learningCalendar } from '../calendar/due-calendar.js';
import { calendarLimits, type CalendarLimits } from '../calendar/limits.js';
import { ApiError } from '../errors.js';
import { type Api } from '../http/route.js';
import { companyAddressesOn } from '../invites/company-look.js';
import { hashOf } from '../invites/link.js';

const FILE_NAME = 'due-dates.ics';

const noCalendar = (): ApiError => new ApiError('not_found', 'There is no such calendar');

interface Asked {
  key: string;
  address: string;
}

// The same steps and the same answer for a key that is malformed, unknown, old or ended.
async function ownerOf(
  db: Database,
  limits: CalendarLimits,
  asked: Asked,
): Promise<{ owner: CalendarOwner; keyHash: string }> {
  const keyHash = hashOf(asked.key);
  const owner = await calendarOwner(db, keyHash);
  if (!owner) {
    limits.missed(asked.address);
    throw noCalendar();
  }
  limits.read(keyHash);
  return { owner, keyHash };
}

/** Where the person's LMS opens: its own address shows its own sign-in. */
const webOf = (webOrigin: string | undefined, { slug }: CalendarOwner): string | undefined =>
  webOrigin && slug && companyAddressesOn() ? `${webOrigin}/${slug}` : webOrigin;

function sendCalendar(file: string, res: Response): Promise<void> {
  res.set('X-Robots-Tag', 'noindex');
  res.attachment(FILE_NAME).type(`${CALENDAR_FILE_TYPE}; charset=utf-8`).send(file);
  return Promise.resolve();
}

export function registerCalendarRoute(
  api: Api,
  db: () => Database,
  webOrigin: string | undefined,
): void {
  const limits = calendarLimits();

  // Public because a calendar app sends no sign-in: the key in the address is the credential, and
  // who it was given to is checked again on every read.
  api.route({
    method: 'get',
    path: '/calendar/:key',
    access: 'public',
    params: z.object({ key: z.string() }),
    response: z.string(),
    statuses: [200],
    sends: [CALENDAR_FILE_TYPE],
    errors: ['not_found', 'too_many_requests'],
    cacheControl: 'private, no-store',
    handler: async ({ params, clientAddress, log }) => {
      const asked = { key: params.key, address: clientAddress };
      const { owner, keyHash } = await ownerOf(db(), limits, asked);
      // Before the courses, which ask for the link once more.
      const events = await eventsForCalendar(db(), owner);
      const courses = await listDueCourses(db(), owner, keyHash);
      if (!courses) {
        throw noCalendar();
      }
      const { userId, organisationId } = owner;
      log({ level: 'info', msg: 'calendar read', userId, organisationId, courses: courses.length });
      return learningCalendar({ courses, events }, webOf(webOrigin, owner), new Date());
    },
    send: (file, _req, res) => sendCalendar(file, res),
  });
}
