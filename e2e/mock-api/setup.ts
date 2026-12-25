import type { IncomingMessage, ServerResponse } from 'node:http';
import { isDeepStrictEqual } from 'node:util';
import type { CompleteSetup, Setup } from '@open-lms/contracts';
import { failure } from './answers.ts';
import { madeLms } from './my-lms.ts';
import { permissionsNow, readJson, send, tokenOf } from './people.ts';

const unfinished: Setup = {
  name: 'Example School',
  choices: null,
  completedAt: null,
  version: 0,
  slug: null,
};
// An organisation from before setup existed: finished, with no saved choices.
const finished: Setup = { ...unfinished, completedAt: '2026-12-01T09:00:00.000Z' };
const setups = new Map<string, Setup>();
const setupFor = (token: string): Setup => {
  const { name, slug } = madeLms(token) ?? unfinished;
  const fresh = { ...unfinished, name, slug };
  return setups.get(token) ?? (token.startsWith('new-admin') ? fresh : finished);
};

const isStale = (current: Setup, { version, previousName = current.name }: CompleteSetup) =>
  version !== current.version || previousName !== current.name;

export async function answerSetup(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const token = tokenOf(req);
  if (!permissionsNow(token).includes('platform.manage')) {
    return send(res, failure('forbidden'));
  }
  if (req.method === 'GET') {
    return send(res, { status: 200, body: setupFor(token) });
  }
  if (req.method !== 'PUT') {
    return send(res, failure('not_found'));
  }
  const body = (await readJson(req)) as CompleteSetup;
  const { name, choices, finish, version } = body;
  const current = setupFor(token);
  if (isStale(current, body)) {
    return send(res, failure('conflict'));
  }
  const next: Setup = { ...current, name, choices: choices ?? current.choices };
  if (current.completedAt === null && finish === undefined) {
    next.completedAt = new Date().toISOString();
  }
  // Until setup is finished there is no version to count.
  if (!isDeepStrictEqual(next, current)) {
    setups.set(token, { ...next, version: next.completedAt === null ? 0 : version + 1 });
  }
  send(res, { status: 200, body: setupFor(token) });
}
