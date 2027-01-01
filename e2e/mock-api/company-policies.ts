// What a company asks its people to read and accept: the same paths, permissions and conflicts as
// the real routes. Everyone who signs in within one test shares one list. There is none at first.
import { randomUUID } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  AcceptPolicyBody,
  CompanyPolicyChangesBody,
  NewCompanyPolicyBody,
  SAY_ACCEPT_AGAIN,
  type CompanyPolicy,
} from '@open-lms/contracts';
import { failure, type Answer } from './answers.ts';
import { keyOf } from './brand.ts';
import { permissionsNow, personaFailure, readJson, send, whoCalls } from './people.ts';

interface Kept extends Omit<CompanyPolicy, 'accepted' | 'people'> {
  key: string;
  acceptFrom: number;
  /** The newest version each person accepted, and when. */
  accepted: Map<string, { version: number; at: string }>;
}
interface Caller {
  token: string;
  actorId: string;
  /** What a list is asked for, in small letters. */
  search: string;
}

const ADMIN = '/company-policies';
const MINE = '/me/company-policies';
const PEOPLE = 4;
const NOTHING: Answer = { status: 204, body: null };
const lists = new Map<string, Kept[]>();
const ok = (body: unknown, status = 200): Answer => ({ status, body });
const at = (path: string) => [{ path, message: 'mock' }];
const missing = (): Answer => failure('not_found');
const invalid = (): Answer => failure('validation_failed', at('body'));

function listOf(token: string): Kept[] {
  const key = keyOf(token);
  const list = lists.get(key) ?? [];
  lists.set(key, list);
  return list;
}

const counts = ({ accepted, acceptFrom }: Kept, person: string): boolean =>
  (accepted.get(person)?.version ?? 0) >= acceptFrom;

const forAdmin = (policy: Kept): CompanyPolicy => {
  const { key: _key, acceptFrom: _from, accepted, ...rest } = policy;
  const people = [...accepted.keys()].filter((person) => counts(policy, person));
  return { ...rest, accepted: people.length, people: PEOPLE };
};

function create(list: Kept[], body: unknown): Answer {
  const input = NewCompanyPolicyBody.safeParse(body);
  if (!input.success) {
    return invalid();
  }
  const { publish, key, ...given } = input.data;
  const made = list.find((policy) => policy.key === key);
  if (made) {
    return ok(forAdmin(made), 201);
  }
  const version = publish ? 1 : 0;
  const publishedAt = publish ? new Date().toISOString() : null;
  const more = { id: randomUUID(), key, version, publishedAt, revision: 0 };
  const policy: Kept = { ...given, ...more, acceptFrom: version, accepted: new Map() };
  list.push(policy);
  return ok(forAdmin(policy), 201);
}

const words = ({ title, content }: Pick<Kept, 'title' | 'content'>) =>
  JSON.stringify([title, content]);

/** What the admin said, or that a policy to read only asks nobody now. */
const asksAgain = (said: boolean | undefined, mustAccept: boolean): boolean | undefined =>
  said ?? (mustAccept ? undefined : true);

function change(policy: Kept, body: unknown): Answer {
  const input = CompanyPolicyChangesBody.safeParse(body);
  if (!input.success) {
    return invalid();
  }
  const { publish, revision, acceptAgain, ...given } = input.data;
  if (revision !== policy.revision) {
    return failure('conflict', at('body.revision'));
  }
  const isDraft = policy.version === 0;
  const isNew = isDraft ? publish : words(policy) !== words(given);
  const asks = isDraft || asksAgain(acceptAgain, given.mustAccept);
  if (isNew && asks === undefined) {
    return failure('validation_failed', at(SAY_ACCEPT_AGAIN));
  }
  Object.assign(policy, given, { revision: revision + 1 });
  if (isNew) {
    policy.version += 1;
    policy.publishedAt = new Date().toISOString();
    policy.acceptFrom = asks ? policy.version : policy.acceptFrom;
  }
  return ok(forAdmin(policy));
}

/** Only a draft is deleted. */
function remove(list: Kept[], policy: Kept): Answer {
  if (policy.version > 0) {
    return failure('conflict', at('version'));
  }
  list.splice(list.indexOf(policy), 1);
  return NOTHING;
}

/** Only people who accepted: the mock knows nobody else by name here. */
function people(policy: Kept): Answer {
  const items = [...policy.accepted].map(([id, { version, at: acceptedAt }]) => ({
    ...{ id, name: 'Someone Example', email: 'someone@example.org' },
    ...{ acceptedAt, acceptedVersion: version },
  }));
  return ok({ items, nextCursor: null, total: items.length });
}

const CSV = '\ufeff"Name","Email","Policy","Accepted","Version accepted","Accepted on (UTC)"\r\n';

async function answerAdmin(
  req: IncomingMessage,
  { token }: Caller,
  [id, part, file]: string[],
): Promise<Answer> {
  if (!permissionsNow(token).includes('platform.manage')) {
    return failure('forbidden');
  }
  const list = listOf(token);
  if (id === undefined) {
    return req.method === 'POST'
      ? create(list, await readJson(req))
      : ok({ items: list.map(forAdmin) });
  }
  const policy = list.find((one) => one.id === id);
  if (!policy) {
    return missing();
  }
  if (part === 'people') {
    return file ? ok(CSV) : people(policy);
  }
  if (req.method === 'DELETE') {
    return remove(list, policy);
  }
  return req.method === 'PUT' ? change(policy, await readJson(req)) : ok(forAdmin(policy));
}

const wordsOf = ({ title, version, content }: Kept) => ({ title, version, content });

function openFor(published: Kept[], person: string): Answer {
  const open = published.filter((policy) => policy.mustAccept && !counts(policy, person));
  const [next] = open;
  return ok({ policy: next ? { id: next.id, ...wordsOf(next) } : null, left: open.length });
}

/** What a person may read, or those with the words in the title or the text. */
function mine(published: Kept[], person: string, search: string): Answer {
  const found = published.filter(({ title, content }) =>
    `${title}\n${content.kind === 'text' ? content.text : ''}`.toLowerCase().includes(search),
  );
  const items = found.map(({ id, title, content, accepted }) => ({
    ...{ id, title, url: content.kind === 'link' ? content.url : null },
    acceptedAt: accepted.get(person)?.at ?? null,
    acceptedVersion: accepted.get(person)?.version ?? null,
  }));
  return ok({ items });
}

async function answerMine(
  req: IncomingMessage,
  { token, actorId, search }: Caller,
  [id, part]: string[],
): Promise<Answer> {
  const published = listOf(token).filter(({ version }) => version > 0);
  if (id === undefined) {
    return mine(published, actorId, search);
  }
  if (id === 'open') {
    return openFor(published, actorId);
  }
  const policy = published.find((one) => one.id === id);
  if (!policy) {
    return missing();
  }
  if (part !== 'accept') {
    return ok(wordsOf(policy));
  }
  const input = AcceptPolicyBody.safeParse(await readJson(req));
  if (!input.success) {
    return invalid();
  }
  const { version } = input.data;
  if (version !== policy.version) {
    return failure('conflict', at('body.version'));
  }
  if (policy.accepted.get(actorId)?.version !== version) {
    policy.accepted.set(actorId, { version, at: new Date().toISOString() });
  }
  return NOTHING;
}

export const isCompanyPoliciesPath = (path: string): boolean =>
  [ADMIN, MINE].some((start) => path === start || path.startsWith(`${start}/`));

export async function answerCompanyPolicies(
  req: IncomingMessage,
  res: ServerResponse,
  { pathname, searchParams }: URL,
): Promise<void> {
  const who = whoCalls(req);
  if (!('token' in who)) {
    send(res, personaFailure(who));
    return;
  }
  const start = pathname.startsWith(ADMIN) ? ADMIN : MINE;
  const rest = pathname.slice(start.length).split('/').slice(1);
  const caller = { ...who, search: searchParams.get('search')?.toLowerCase() ?? '' };
  send(res, await (start === ADMIN ? answerAdmin : answerMine)(req, caller, rest));
}
