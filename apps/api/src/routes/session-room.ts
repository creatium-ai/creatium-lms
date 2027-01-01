import {
  attemptCap,
  cutText,
  MySessionDateParams,
  RoomAddress,
  SessionDateParams,
} from '@open-lms/contracts';
import {
  type Database,
  type OpenRoom,
  roomForLearner,
  roomForTrainer,
  type RoomResult,
} from '@open-lms/db';
import { type Principal } from '../auth/principal.js';
import { ApiError } from '../errors.js';
import { type Log } from '../http/request-context.js';
import { type Api } from '../http/route.js';
import { type Guest, MeetingError, type Room } from '../modules/meetings/provider.js';
import { PROVIDERS } from '../modules/meetings/providers.js';
import { meetingServerOf, type Meetings, NO_MEETINGS } from '../modules/meetings/settings.js';
import { MARKS } from './course-sessions.js';
import { ownAttempt } from '../learning/own-attempt.js';
import { REFUSED } from './learning-refusals.js';
import { registerMeetingServer } from './meeting-server.js';

// For one person. Each time asks the company's server, which this must not be used to flood.
const JOINS = { most: 10, windowMs: 60_000 };
/** A session may run over. */
const AFTER_THE_END_MS = 60 * 60_000;
const NAME_MOST = 128;
/** Said for someone without a name here. Their email is never given to the meeting server. */
const NO_NAME = 'Participant';
/** Line breaks, and marks that turn the direction of what is written after them. */
const NOT_IN_A_NAME = /[\p{Cc}\p{Zl}\p{Zp}\u202a-\u202e\u2066-\u2069]/gu;
const PRIVATE = 'private, no-store';

const closed = () =>
  new ApiError('conflict', 'The meeting room opens 15 minutes before the start, until the end');
const notHere = () =>
  new ApiError('provider_unavailable', 'The meeting room cannot be opened right now');

const noPlace = () => new ApiError('not_found', 'You have no place in such a meeting room');

const NOT_OPEN = { ...REFUSED, closed, not_found: noPlace, not_session: noPlace };

const guestOf = ({ displayName }: Principal, moderates: boolean): Guest => ({
  name: cutText((displayName ?? '').replace(NOT_IN_A_NAME, ' ').trim(), NAME_MOST) || NO_NAME,
  moderates,
});

const roomOf = ({ dateId, title, endsAt }: OpenRoom): Room => ({
  id: `lms-${dateId}`,
  name: title,
  closesAt: new Date(endsAt.getTime() + AFTER_THE_END_MS),
});

function opened(result: RoomResult): OpenRoom {
  if (result.status !== 'open') {
    throw NOT_OPEN[result.status]();
  }
  return result.room;
}

interface Entering {
  principal: Principal;
  log: Log;
  moderates: boolean;
  /** Whether they may go in. Asked before the server is called, and again once it answered. */
  ask: (enters: boolean) => Promise<RoomResult>;
}

/** Lets one person in through this server, which makes the room when it is not there yet. */
function doorOf(db: () => Database, meetings: Meetings) {
  const joins = attemptCap(JOINS);
  return async ({ principal, log, moderates, ask }: Entering): Promise<RoomAddress> => {
    const room = opened(await ask(false));
    if (!joins.take(principal.id)) {
      const retryAfterMs = joins.waitMs(principal.id);
      const message = 'Too many tries. Try again in a minute.';
      throw new ApiError('too_many_requests', message, undefined, { retryAfterMs });
    }
    const found = await meetingServerOf(db(), meetings, principal.organisationId);
    if (!found) {
      throw notHere();
    }
    try {
      const addressFor = await PROVIDERS[found.provider].open(found.server, roomOf(room));
      opened(await ask(true));
      return { url: addressFor(guestOf(principal, moderates)) };
    } catch (err) {
      if (!(err instanceof MeetingError)) {
        throw err;
      }
      const { reason, code } = err;
      log({ level: 'warn', msg: 'meeting room not opened', reason, code });
      throw notHere();
    }
  };
}

/** The ways into the meeting room of a date: for a learner with a place, and for who leads it. */
function registerSessionRoom(api: Api, db: () => Database, meetings: Meetings): void {
  const enter = doorOf(db, meetings);
  api.route({
    method: 'post',
    path: '/me/attempts/:attemptId/sessions/:dateId/join',
    access: 'signed-in',
    params: MySessionDateParams,
    response: RoomAddress,
    errors: ['not_found', 'conflict', 'opens_after', 'too_many_requests', 'provider_unavailable'],
    cacheControl: PRIVATE,
    handler: async ({ principal, params, log }) => {
      const mine = await ownAttempt(db(), principal, params.attemptId);
      const ask = (enters: boolean) => roomForLearner(db(), { ...params, ...mine, enters });
      return enter({ principal, log, moderates: false, ask });
    },
  });
  api.route({
    method: 'post',
    path: '/courses/:courseId/session-dates/:dateId/join',
    // As marking who was there: whoever moderates sees by name who is in the room.
    access: MARKS,
    params: SessionDateParams,
    response: RoomAddress,
    errors: ['not_found', 'conflict', 'too_many_requests', 'provider_unavailable'],
    cacheControl: PRIVATE,
    handler: ({ principal, scope, params, log }) => {
      const ask = () => roomForTrainer(db(), { scope, ...params });
      return enter({ principal, log, moderates: true, ask });
    },
  });
}

/** The company's meeting server, and the rooms on it. */
export function registerMeetings(api: Api, db: () => Database, meetings = NO_MEETINGS): void {
  registerMeetingServer(api, db, meetings);
  registerSessionRoom(api, db, meetings);
}
