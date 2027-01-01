import { randomUUID } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  ConfirmDomainJoinBody,
  DomainJoinBody,
  DomainJoinChanges,
  type DomainJoinResponse,
  type DomainJoinSettings,
} from '@open-lms/contracts';
import { failure, type Answer } from './answers.ts';
import { organisationKey } from './mcp.ts';
import { permissionsNow, personaFailure, readJson, send, whoCalls } from './people.ts';

const settings = new Map<string, DomainJoinSettings>();
const FIRST: DomainJoinSettings = {
  enabled: false,
  version: 0,
  domains: [],
  proof: 'lms-join=2f0c1d7a9be45c3380d1f6a2c4e97b5d10a8e3f66b2d4c19f7083a5be1d2c640',
  available: true,
};

function save(token: string, now: DomainJoinSettings, body: unknown): Answer {
  const read = DomainJoinChanges.safeParse(body);
  if (!read.success) {
    return failure('validation_failed', [{ path: 'body.domains', message: 'invalid' }]);
  }
  // The record of this one never shows up.
  if (read.data.enabled && read.data.domains.some((domain) => domain.startsWith('new.'))) {
    return failure('validation_failed', [{ path: 'body.dns', message: 'missing' }]);
  }
  const saved = { ...now, ...read.data, version: now.version + 1 };
  settings.set(organisationKey(token), saved);
  return { status: 200, body: saved };
}

export async function answerDomainJoin(req: IncomingMessage, res: ServerResponse) {
  const caller = whoCalls(req);
  if ('status' in caller) {
    return send(res, personaFailure(caller));
  }
  const { token } = caller;
  if (!permissionsNow(token).includes('platform.manage')) {
    return send(res, failure('forbidden'));
  }
  const now = settings.get(organisationKey(token)) ?? FIRST;
  send(
    res,
    req.method === 'GET' ? { status: 200, body: now } : save(token, now, await readJson(req)),
  );
}

/** The code stands in for one read from a mailbox. */
const CODE = '0152370481';
const OUTCOMES: Readonly<Record<string, DomainJoinResponse['outcome']>> = {
  invited: 'invite',
  member: 'existing',
  left: 'unavailable',
};
const pending = new Map<string, string>();

export const isJoinPath = (path: string) => path.startsWith('/companies/hill-school/join');

/** The start of the address decides what comes after a right code. */
function joinAnswer(path: string, body: unknown): Answer {
  if (!path.endsWith('/confirm')) {
    const read = DomainJoinBody.safeParse(body);
    const id = randomUUID();
    pending.set(id, read.data?.email ?? '');
    return read.success ? { status: 200, body: { id } } : failure('validation_failed');
  }
  const read = ConfirmDomainJoinBody.safeParse(body);
  const email = read.success && read.data.code === CODE && pending.get(read.data.id);
  if (!email) {
    return failure('validation_failed', [{ path: 'body.code', message: 'invalid' }]);
  }
  return { status: 200, body: { outcome: OUTCOMES[email.split('@')[0]] ?? 'created', email } };
}

export async function answerJoin(req: IncomingMessage, res: ServerResponse, url: URL) {
  send(res, joinAnswer(url.pathname, await readJson(req)));
}
