// The meeting server routes of the mock API: the same paths, permission and shapes as the real one
// (apps/api/src/routes/meeting-server.ts). It calls no server. Each token has its own.
import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  meetingAddressOf,
  MeetingServerBody,
  type MeetingServerSettings,
} from '@open-lms/contracts';
import { failure, type Answer } from './answers.ts';
import { permissionsNow, personaFailure, readJson, send, whoCalls } from './people.ts';

const PATH = '/admin/meeting-server';
/** A secret that ends in this is refused when it is checked. */
const REFUSED_ENDING = '0000';
/** Where a meeting room is opened. Nothing is there: a test answers it. */
export const ROOM_URL = 'https://meet.example.org/bigbluebutton/api/join?fullName=Ada';
const servers = new Map<string, MeetingServerSettings['server']>();

const ok = (body: unknown): Answer => ({ status: 200, body });
const wrong = (field: string): Answer =>
  failure('validation_failed', [{ path: `body.${field}`, message: 'mock: not right' }]);
const settingsFor = (token: string): MeetingServerSettings => ({
  status: 'ready',
  server: servers.get(token) ?? null,
});
export const hasMeetingServer = (token: string): boolean => !!servers.get(token);

const isMoved = (token: string, seen: string | null | undefined): boolean =>
  typeof seen === 'string' && seen !== (servers.get(token)?.changedAt ?? 'none');

const checkedWith = (secret = ''): Answer =>
  ok({ result: secret.endsWith(REFUSED_ENDING) ? 'secret_refused' : 'ok' });

function takeIn(token: string, raw: unknown, checks: boolean): Answer {
  const { data } = MeetingServerBody.safeParse(raw);
  const address = data && meetingAddressOf(data.address);
  if (!data || !address) {
    return wrong('address');
  }
  if (isMoved(token, data.seenChangedAt)) {
    return failure('conflict');
  }
  if (!data.secret && servers.get(token)?.address !== address) {
    return wrong('secret');
  }
  if (checks) {
    return checkedWith(data.secret);
  }
  const changedAt = new Date().toISOString();
  const { provider } = data;
  servers.set(token, { provider, address, changedAt, changedBy: 'Asha Rao', unreadable: false });
  return ok(settingsFor(token));
}

function remove(token: string, seen: string | null): Answer {
  if (!servers.has(token)) {
    return failure('not_found');
  }
  if (isMoved(token, seen)) {
    return failure('conflict');
  }
  servers.delete(token);
  return ok(settingsFor(token));
}

async function answer(req: IncomingMessage, url: URL): Promise<Answer> {
  const caller = whoCalls(req);
  if ('status' in caller) {
    return personaFailure(caller);
  }
  const { token } = caller;
  if (!permissionsNow(token).includes('platform.manage')) {
    return failure('forbidden');
  }
  if (req.method === 'DELETE') {
    return remove(token, url.searchParams.get('seenChangedAt'));
  }
  return req.method === 'GET'
    ? ok(settingsFor(token))
    : takeIn(token, await readJson(req), url.pathname.endsWith('/check'));
}

export const isMeetingServerPath = (pathname: string): boolean =>
  pathname === PATH || pathname === `${PATH}/check`;

export async function answerMeetingServer(
  req: IncomingMessage,
  res: ServerResponse,
  url: URL,
): Promise<void> {
  send(res, await answer(req, url));
}
