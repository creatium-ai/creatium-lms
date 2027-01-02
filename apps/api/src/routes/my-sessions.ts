import {
  AttemptParams,
  CALENDAR_FILE_TYPE,
  ChooseSessionBody,
  MySessionDateParams,
  MySessions,
} from '@open-lms/contracts';
import { chooseSession, type Database, mySessions } from '@open-lms/db';
import { z } from 'zod';
import { sessionCalendar } from '../calendar/session-calendar.js';
import { ApiError } from '../errors.js';
import { type Api } from '../http/route.js';
import { ownAttempt } from '../learning/own-attempt.js';
import { REFUSED } from './learning-refusals.js';
import { toMySessions } from './session-shapes.js';

const PATH = '/me/attempts/:attemptId/sessions';

const NOT_CHOSEN = {
  ...REFUSED,
  not_session: () => new ApiError('conflict', 'This lesson is not a classroom session'),
  gone: () => new ApiError('conflict', 'This date can no longer be chosen'),
  full: () => new ApiError('conflict', 'This date is full'),
  done: () => new ApiError('conflict', 'This lesson is done already'),
};

const FILE_NAME = 'session.ics';
const noDate = () => new ApiError('not_found', 'You have no place on such a date');

/** The date in a file for a calendar. Only for someone with a place, because the link is in it. */
function registerCalendarFile(api: Api, db: () => Database): void {
  api.route({
    method: 'get',
    path: `${PATH}/:dateId/calendar`,
    access: 'signed-in',
    params: MySessionDateParams,
    response: z.string(),
    sends: [CALENDAR_FILE_TYPE],
    statuses: [200],
    errors: ['not_found', 'conflict', 'opens_after'],
    cacheControl: 'private, no-store',
    handler: async ({ principal, params: { attemptId, dateId } }) => {
      const result = await mySessions(db(), await ownAttempt(db(), principal, attemptId));
      if (result.status !== 'found') {
        throw NOT_CHOSEN[result.status]();
      }
      const found = result.dates.find(({ date }) => date.id === dateId.toLowerCase());
      if (found?.mine?.state !== 'going' || found.date.canceledAt !== null) {
        throw noDate();
      }
      return sessionCalendar(result.title, found.date, new Date());
    },
    send: (file, _req, res) => {
      res.attachment(FILE_NAME).type(`${CALENDAR_FILE_TYPE}; charset=utf-8`).send(file);
      return Promise.resolve();
    },
  });
}

/** The dates of one classroom session and my place on one. Nobody else's attempt exists here. */
export function registerMySessions(api: Api, db: () => Database): void {
  registerCalendarFile(api, db);
  api.route({
    method: 'get',
    path: PATH,
    access: 'signed-in',
    params: AttemptParams,
    response: MySessions,
    errors: ['not_found', 'conflict', 'opens_after'],
    handler: async ({ principal, params }) => {
      const mine = await ownAttempt(db(), principal, params.attemptId);
      const result = await mySessions(db(), { ...params, ...mine });
      if (result.status !== 'found') {
        throw NOT_CHOSEN[result.status]();
      }
      return toMySessions(result);
    },
  });

  /** Signs me up for one date in place of the one I had, or gives mine up. */
  api.route({
    method: 'put',
    path: PATH,
    access: 'signed-in',
    params: AttemptParams,
    body: ChooseSessionBody,
    response: MySessions,
    errors: ['not_found', 'conflict', 'opens_after'],
    handler: async ({ principal, params, body }) => {
      const mine = await ownAttempt(db(), principal, params.attemptId);
      const result = await chooseSession(db(), { ...params, ...mine, ...body });
      if (result.status !== 'found') {
        throw NOT_CHOSEN[result.status]();
      }
      return toMySessions(result);
    },
  });
}
