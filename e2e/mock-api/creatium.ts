// The Creatium routes of the mock API: the same paths, permission and shapes as the real one
// (apps/api/src/routes/creatium.ts). It does not call Creatium. Each token has its own key.
import type { IncomingMessage, ServerResponse } from 'node:http';
import { CreatiumCheckBody, CreatiumKeyBody, type CreatiumSettings } from '@open-lms/contracts';
import { failure, type Answer } from './answers.ts';
import { permissionsNow, personaFailure, readJson, send, whoCalls } from './people.ts';

const PATH = '/admin/creatium';
/** A key that ends in this is refused when it is checked. */
const REFUSED_ENDING = '0000';
const keys = new Map<string, CreatiumSettings['key']>();

const ok = (body: unknown): Answer => ({ status: 200, body });
const wrongKey = (): Answer =>
  failure('validation_failed', [{ path: 'body.key', message: 'mock: bad key' }]);
const settingsFor = (token: string): CreatiumSettings => ({
  status: 'ready',
  key: keys.get(token) ?? null,
});

const isMoved = (token: string, seen: string | null | undefined): boolean =>
  typeof seen === 'string' && seen !== (keys.get(token)?.changedAt ?? 'none');
const moved = (): Answer =>
  failure('conflict', [{ path: 'seenChangedAt', message: 'mock: changed at another time' }]);

function save(token: string, raw: unknown): Answer {
  const { data } = CreatiumKeyBody.safeParse(raw);
  if (!data) {
    return wrongKey();
  }
  if (isMoved(token, data.seenChangedAt)) {
    return moved();
  }
  keys.set(token, {
    lastFour: data.key.slice(-4),
    changedAt: new Date().toISOString(),
    changedBy: 'Asha Rao',
    unreadable: false,
  });
  return ok(settingsFor(token));
}

function check(token: string, raw: unknown): Answer {
  const { data } = CreatiumCheckBody.safeParse(raw);
  if (!data) {
    return wrongKey();
  }
  if (!data.key && isMoved(token, data.seenChangedAt)) {
    return moved();
  }
  const ending = data.key?.slice(-4) ?? keys.get(token)?.lastFour;
  if (ending === undefined) {
    return wrongKey();
  }
  return ok({ result: ending === REFUSED_ENDING ? 'key_refused' : 'ok' });
}

function remove(token: string, seen: string | null): Answer {
  if (!keys.has(token)) {
    return failure('not_found');
  }
  if (isMoved(token, seen)) {
    return moved();
  }
  keys.delete(token);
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
  if (url.pathname.endsWith('/check')) {
    return check(token, await readJson(req));
  }
  if (req.method === 'PUT') {
    return save(token, await readJson(req));
  }
  if (req.method === 'DELETE') {
    return remove(token, url.searchParams.get('seenChangedAt'));
  }
  return ok(settingsFor(token));
}

export const isCreatiumPath = (pathname: string): boolean =>
  pathname === PATH || pathname === `${PATH}/check`;

export async function answerCreatium(
  req: IncomingMessage,
  res: ServerResponse,
  url: URL,
): Promise<void> {
  send(res, await answer(req, url));
}
