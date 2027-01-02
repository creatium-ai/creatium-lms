import {
  attemptCap,
  MeetingCheckResult,
  meetingAddressOf,
  MeetingServerBody,
  MeetingServerSeen,
  MeetingServerSettings,
} from '@open-lms/contracts';
import {
  aiKeyMoved,
  type Database,
  findMeetingServer,
  removeMeetingServer,
  saveMeetingServer,
} from '@open-lms/db';
import { type z } from 'zod';
import { ApiError } from '../errors.js';
import { type Log } from '../http/request-context.js';
import { type Api } from '../http/route.js';
import { seenOf } from '../http/seen.js';
import { MeetingError } from '../modules/meetings/provider.js';
import { PROVIDERS } from '../modules/meetings/providers.js';
import { meetingOwner, type Meetings, meetingSettings } from '../modules/meetings/settings.js';
import { type SecretBox } from '../modules/secrets/secret-box.js';
import { actorOf, refusalOf } from '../people/answer.js';
import { peoplePolicy } from '../people/policy.js';

const PATH = '/admin/meeting-server';
const ACCESS = 'platform.manage';
const policy = peoplePolicy(ACCESS);
// For one company, as with the tests of its LTI tools.
const CHECKS = { most: 10, windowMs: 60_000 };
type GetDb = () => Database;
type Sent = z.output<typeof MeetingServerBody>;

const invalid = (field: string, message: string) =>
  new ApiError('validation_failed', message, [{ path: `body.${field}`, message }]);
const secretNeeded = () => invalid('secret', 'Give the secret of this server');
const moved = () =>
  new ApiError('conflict', 'The meeting server was changed since it was seen. Look at it again.', [
    { path: 'seenChangedAt', message: 'The meeting server was changed at another time' },
  ]);

const REFUSALS = {
  not_allowed: () => refusalOf('not_allowed'),
  not_found: () => new ApiError('not_found', 'There is no meeting server'),
  key_needed: secretNeeded,
  moved,
};

function boxOf({ status, box }: Meetings): SecretBox {
  if (status !== 'ready' || !box) {
    throw new ApiError('conflict', 'This install is not set up to use a meeting server');
  }
  return box;
}

/** The server that was typed in, for this company. */
function namedIn(organisationId: string, { provider, address: text }: Sent) {
  const address = meetingAddressOf(text);
  if (!address) {
    throw invalid('address', 'Give the https address of the server');
  }
  return { organisationId, provider, address };
}

function registerServer(api: Api, db: GetDb, meetings: Meetings): void {
  api.route({
    method: 'put',
    path: PATH,
    access: ACCESS,
    body: MeetingServerBody,
    response: MeetingServerSettings,
    errors: ['conflict'],
    handler: async ({ principal, requestId, body }) => {
      const box = boxOf(meetings);
      const named = namedIn(principal.organisationId, body);
      const result = await saveMeetingServer(db(), actorOf(principal, requestId), policy, {
        ...named,
        key: body.secret === undefined ? undefined : box.seal(body.secret, meetingOwner(named)),
        seenChangedAt: seenOf({ savedAt: body.seenChangedAt }),
      });
      if (result !== 'saved') {
        throw REFUSALS[result]();
      }
      return meetingSettings(db(), meetings, principal.organisationId);
    },
  });
  // Works whatever the install allows, so a secret can always be taken away.
  api.route({
    method: 'delete',
    path: PATH,
    access: ACCESS,
    query: MeetingServerSeen,
    response: MeetingServerSettings,
    errors: ['not_found', 'conflict'],
    handler: async ({ principal, requestId, query }) => {
      const seen = seenOf({ savedAt: query.seenChangedAt });
      const result = await removeMeetingServer(db(), actorOf(principal, requestId), policy, seen);
      if (result !== 'done') {
        throw REFUSALS[result]();
      }
      return meetingSettings(db(), meetings, principal.organisationId);
    },
  });
}

/** The secret given, or the saved one, which only opens for the address it was saved with. */
async function secretToCheck(
  db: Database,
  box: SecretBox,
  named: ReturnType<typeof namedIn>,
  { secret, seenChangedAt }: Sent,
): Promise<string> {
  const saved = await findMeetingServer(db, named.organisationId);
  if (aiKeyMoved(saved, seenOf({ savedAt: seenChangedAt }))) {
    throw moved();
  }
  const found = secret ?? (saved && box.open(saved, meetingOwner(named)));
  if (found === undefined) {
    throw secretNeeded();
  }
  return found;
}

async function resultOf(call: Promise<void>, log: Log): Promise<MeetingCheckResult> {
  try {
    await call;
    return { result: 'ok' };
  } catch (err) {
    if (!(err instanceof MeetingError)) {
      throw err;
    }
    const { reason, code } = err;
    log({ level: 'info', msg: 'meeting server check failed', reason, code });
    return { result: reason === 'refused' ? 'secret_refused' : 'unreachable' };
  }
}

/** Asks the server something harmless, so a wrong address or secret is found while the admin is here. */
function registerCheck(api: Api, db: GetDb, meetings: Meetings): void {
  const checks = attemptCap(CHECKS);
  api.route({
    method: 'post',
    path: `${PATH}/check`,
    access: ACCESS,
    body: MeetingServerBody,
    response: MeetingCheckResult,
    errors: ['conflict', 'too_many_requests'],
    handler: async ({ principal: { organisationId }, body, log }) => {
      const box = boxOf(meetings);
      const named = namedIn(organisationId, body);
      const secret = await secretToCheck(db(), box, named, body);
      if (!checks.take(organisationId)) {
        const retryAfterMs = checks.waitMs(organisationId);
        const message = 'Too many checks. Try again in a minute.';
        throw new ApiError('too_many_requests', message, undefined, { retryAfterMs });
      }
      const { provider, address } = named;
      const { fetch } = meetings;
      return resultOf(PROVIDERS[provider].check({ address, secret, fetch }), log);
    },
  });
}

/** The company's own meeting server. Its secret is taken in and never given out. */
export function registerMeetingServer(api: Api, db: GetDb, meetings: Meetings): void {
  api.route({
    method: 'get',
    path: PATH,
    access: ACCESS,
    response: MeetingServerSettings,
    handler: ({ principal }) => meetingSettings(db(), meetings, principal.organisationId),
  });
  registerServer(api, db, meetings);
  registerCheck(api, db, meetings);
}
