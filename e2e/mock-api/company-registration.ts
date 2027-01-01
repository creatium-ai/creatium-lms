// People joining a company by themselves: the settings of an admin, those who wait, and the public
// page. Everyone who signs in within one test shares one setting; the public page keeps its codes.
import { randomUUID } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  CheckJoinBody,
  CompanyRegistrationBody,
  JoinCompanyBody,
  type CompanyRegistration,
  type WaitingToJoin,
} from '@open-lms/contracts';
import { failure, type Answer } from './answers.ts';
import { keyOf } from './brand.ts';
import { INVITE_TOKENS } from './invite-tokens.ts';
import { permissionsNow, personaFailure, readJson, send, whoCalls } from './people.ts';

interface Kept {
  settings: CompanyRegistration;
  waiting: WaitingToJoin[];
}

const SETTINGS = '/company-registration';
const JOIN = '/join-company';
const ONE = /^\/company-registration\/requests\/([^/]+?)(\/approve)?$/;
const CODES: readonly string[] = ['015237', 'KM7PQ2RST4'];
const OWN_DOMAIN = 'example.org';
/** An admin has to approve this one first. */
const WAITS = 'waits@lake-school.example';
const kept = new Map<string, Kept>();
/** The address that asked, by the id of its request. */
const asked = new Map<string, string>();

const ok = (body: unknown, status = 200): Answer => ({ status, body });
const at = (path: string) => [{ path, message: 'mock' }];

export const isRegistrationPath = (path: string): boolean =>
  path.startsWith(SETTINGS) || path.startsWith(JOIN);

const fresh = (): Kept => ({
  settings: {
    ...{ enabled: false, needsApproval: true, domains: [], revision: 0, blocked: null },
    ownDomain: OWN_DOMAIN,
  },
  waiting: [],
});

/** Two ask as soon as it is turned on, so that other tests see nobody waiting. */
const firstToAsk = (): WaitingToJoin[] => [
  { id: randomUUID(), email: 'ivo.lund@lake-school.example', askedAt: '2026-12-28T09:00:00.000Z' },
  { id: randomUUID(), email: 'nia.cole@lake-school.example', askedAt: '2026-12-29T10:00:00.000Z' },
];

function keptFor(token: string): Kept {
  const key = keyOf(token);
  const mine = kept.get(key) ?? fresh();
  kept.set(key, mine);
  return mine;
}

function save(mine: Kept, body: unknown): Answer {
  const input = CompanyRegistrationBody.safeParse(body);
  if (!input.success) {
    return failure('validation_failed', at('body.domains'));
  }
  if (input.data.revision !== mine.settings.revision) {
    return failure('conflict', at('body.revision'));
  }
  if (input.data.enabled && !mine.settings.enabled) {
    mine.waiting = firstToAsk();
  }
  const { domains, revision } = input.data;
  mine.settings = {
    ...{ ...mine.settings, ...input.data, revision: revision + 1 },
    needsApproval: input.data.needsApproval || domains.some((domain) => domain !== OWN_DOMAIN),
  };
  return ok(mine.settings);
}

function answerWaiting(mine: Kept, path: string): Answer {
  const [, id, yes] = ONE.exec(path) ?? [];
  const left = mine.waiting.filter((one) => one.id !== id);
  if (left.length === mine.waiting.length) {
    return failure('not_found');
  }
  mine.waiting = left;
  return yes ? ok({ mail: 'sent' }) : ok(null, 204);
}

function forAdmin(mine: Kept, method: string | undefined, path: string, body: unknown): Answer {
  if (path === SETTINGS) {
    return method === 'PUT' ? save(mine, body) : ok(mine.settings);
  }
  return path === `${SETTINGS}/requests`
    ? ok({ items: mine.waiting, total: mine.waiting.length })
    : answerWaiting(mine, path);
}

/** Whoever types what, the first answer is the same. The code stands in for a mailbox. */
function forJoining(path: string, body: unknown): Answer {
  if (path === JOIN) {
    const input = JoinCompanyBody.safeParse(body);
    if (!input.success) {
      return failure('validation_failed', at('body.email'));
    }
    const id = randomUUID();
    asked.set(id, input.data.email);
    return ok({ id });
  }
  const input = CheckJoinBody.safeParse(body);
  const email =
    input.success && CODES.includes(input.data.code) ? asked.get(input.data.id) : undefined;
  if (email === undefined) {
    return failure('validation_failed', at('body.code'));
  }
  return ok(email === WAITS ? { waiting: true } : { token: INVITE_TOKENS.joining });
}

function asAdmin(req: IncomingMessage, path: string, body: unknown): Answer {
  const who = whoCalls(req);
  if ('status' in who) {
    return personaFailure(who);
  }
  const needs = path === SETTINGS ? 'platform.manage' : 'people.manage';
  return permissionsNow(who.token).includes(needs)
    ? forAdmin(keptFor(who.token), req.method, path, body)
    : failure('forbidden');
}

export async function answerRegistration(
  req: IncomingMessage,
  res: ServerResponse,
  { pathname }: URL,
): Promise<void> {
  const body = req.method === 'GET' ? null : await readJson(req).catch(() => null);
  const isPublic = pathname.startsWith(JOIN);
  send(res, isPublic ? forJoining(pathname, body) : asAdmin(req, pathname, body));
}
