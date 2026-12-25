// The LMSs one account made with "New LMS". Inside such an LMS the caller is somebody else to every
// other route: a new admin with a token of its own, so nothing is shared with the LMS before it.
import { randomUUID } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { COMPANY_HEADERS, NewLmsBody, type MyLms } from '@open-lms/contracts';
import { failure, type Answer } from './answers.ts';
import { permissionsNow, readJson, send, tokenOf } from './people.ts';
import { PEOPLE, type MockPerson } from './personas.ts';
import { hasTwoLms, TWO_LMS } from './two-lms.ts';

interface Made {
  id: string;
  name: string;
  slug: string;
  /** Who made it: the token they are signed in with. */
  owner: string;
}

const PATH = '/me/lms';
const INSIDE = 'new-admin~';
const TAKEN = 'river-mill';
const made = new Map<string, Made>();

/** The made LMS a token stands for. */
export const madeLms = (token: string): Made | undefined =>
  token.startsWith(INSIDE) ? made.get(token.slice(INSIDE.length)) : undefined;

const personaOf = (token: string): MockPerson | undefined => {
  const key = token.replace(/~.*$/, '');
  return Object.hasOwn(PEOPLE, key) ? PEOPLE[key as keyof typeof PEOPLE] : undefined;
};

/** Answers from here on for the LMS the browser has open, if the caller made it. */
export function enterOpenLms(req: IncomingMessage): void {
  const lms = made.get(String(req.headers[COMPANY_HEADERS.open]));
  if (lms?.owner === tokenOf(req)) {
    req.headers.authorization = `Bearer ${INSIDE}${lms.id}`;
  }
}

/** The same person in every LMS of theirs. */
export function personIn(token: string, person: MockPerson): MockPerson {
  const lms = madeLms(token);
  const owner = lms && personaOf(lms.owner);
  if (!owner) {
    return person;
  }
  const { email, displayName } = owner;
  return { ...person, email, displayName, organisationId: lms.id };
}

function listFor(token: string): Answer {
  if (hasTwoLms(token)) {
    return TWO_LMS;
  }
  const open = madeLms(token);
  const owner = open?.owner ?? token;
  const home = personaOf(owner);
  if (!home) {
    return failure('forbidden');
  }
  const mine = [...made.values()].filter((lms) => lms.owner === owner);
  const shared = { logo: null, roles: ['it_admin'], unitRoles: [] };
  const first = { id: home.organisationId, name: 'Example School', slug: null };
  const items: MyLms[] = [first, ...mine].map(({ id, name, slug }) => ({
    ...shared,
    id,
    name,
    slug,
    open: id === (open?.id ?? home.organisationId),
  }));
  const canCreate = permissionsNow(owner).includes('platform.manage');
  return { status: 200, body: { items, canCreate } };
}

function make(token: string, body: unknown): Answer {
  const read = NewLmsBody.safeParse(body);
  if (!read.success) {
    return failure('validation_failed', [{ path: 'body.name', message: 'invalid' }]);
  }
  const { name, slug } = read.data;
  const owner = madeLms(token)?.owner ?? token;
  // Only this run's own: the next run makes the same ones again on a mock API still running.
  if (
    slug === TAKEN ||
    [...made.values()].some((lms) => lms.owner === owner && lms.slug === slug)
  ) {
    return failure('conflict', [{ path: 'body.slug', message: `${slug}-2` }]);
  }
  const id = randomUUID();
  made.set(id, { id, name, slug, owner });
  return { status: 201, body: { id } };
}

export const isMyLmsPath = (path: string): boolean => path === PATH;

export async function answerMyLms(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const token = tokenOf(req);
  send(res, req.method === 'POST' ? make(token, await readJson(req)) : listFor(token));
}
