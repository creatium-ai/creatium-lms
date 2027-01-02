// The people routes of the mock API: the same paths, statuses and error codes as the real one
// (apps/api/src/routes/people.ts). Each access token has its own copy of the organisation, so
// tests that change people do not see each other.
import type { IncomingMessage, ServerResponse } from 'node:http';
import { setTimeout as wait } from 'node:timers/promises';
import { ADMIN_GRANTS_CHANGED, RemoveAdminGrantsBody } from '@open-lms/contracts';
import type {
  BackgroundJob,
  CourseEmailsBody,
  MailSettings,
  OwnField,
  Permission,
  Person,
  PersonRole,
  RemindersBody,
} from '@open-lms/contracts';
import { failure, invalid, withBody, withId, type Answer, type SentCode } from './answers.ts';
import { GROUP_ROUTES } from './groups.ts';
import { unlessMoved } from './changed-meanwhile.ts';
import { seedGroups, type MockGroup } from './groups-data.ts';
import { INVITE_ROUTES } from './invites.ts';
import type { MockMail } from './invites-rules.ts';
import { COURSE_EMAIL_ROUTES } from './course-emails.ts';
import { JOB_ROUTES } from './jobs.ts';
import { WEBHOOK_ROUTES, type MockWebhook } from './webhooks.ts';
import { MAIL_ROUTES } from './mail.ts';
import { REMINDER_ROUTES } from './reminders.ts';
import { IMPORT_ROUTES } from './people-import.ts';
import type { CodeState } from './people-import-code.ts';
import { treeNow } from './org-tree.ts';
import { OWN_FIELD_ROUTES, ownValuesOf, setOwnFields, type MockOwnFields } from './own-fields.ts';
import { saveOwnValues, withoutOwnValues } from './own-values.ts';
import { saveWork, shownWork, withoutWork, type MockWork } from './work.ts';
import { newAdmin, seedPeople } from './people-data.ts';
import { readChanges, readId, readNewPerson, readQuery, readRole } from './people-input.ts';
import { learningNow } from './person-learning.ts';
import {
  letManage,
  listed,
  peopleOverUnits,
  pickedByUnitRole,
  unitRolesOf,
  unitsOf,
} from './people-teams.ts';
import {
  adminReviewOf,
  createPerson,
  deactivatePerson,
  giveRole,
  listPeople,
  permissionsOf,
  reactivatePerson,
  removeAdminGrants,
  removeRole,
  updatePerson,
  type Outcome,
  type Refusal,
  type Scene,
  BY_HAND,
  manualGrantOf,
} from './people-rules.ts';
import {
  BROKEN_REQUEST_ID,
  FAILURES,
  PEOPLE,
  UNREACHABLE,
  type MockFailure,
  type MockPerson,
} from './personas.ts';

/** What a test can make the people routes do for one token (see helpers/people-api.ts). */
export type PeopleFailureMode = 'down' | 'broken' | 'forbidden';
export type PeopleControl =
  | { op: 'fail'; mode: PeopleFailureMode | null }
  | { op: 'slow'; q: string; ms: number }
  | { op: 'edit'; id: string; patch: Partial<Person> }
  | { op: 'remove'; id: string }
  /** Someone of the organisation manages these units from now on. */
  | { op: 'manages'; id: string; units: string[] }
  | { op: 'editGroup'; id: string; patch: Partial<MockGroup> }
  | { op: 'removeGroup'; id: string }
  /** How every invite mail goes from now on. `not_configured` also turns `/mail/status` off. */
  | { op: 'mail'; mode: MockMail; needsKey?: true }
  /** Whether the install was told its web address. Without it no invite link can be made. */
  | { op: 'web'; known: boolean }
  /** Whether invites make each person's sign-in account, as the answers to an invite say. */
  | { op: 'accounts'; made: boolean }
  /** While held, an import of a file gets no answer. */
  | { op: 'holdImport'; held: boolean }
  /** An import of a file is saved, but its answer never comes, as when a proxy cuts it off. */
  | { op: 'importUnanswered' }
  /** How sign-in stands with those an import makes an admin or auditor, in turn. */
  | { op: 'importCodes'; states: CodeState[] }
  /** The company has these fields of its own about people from now on. */
  | ({ op: 'ownFields' } & MockOwnFields)
  /** Who these people report to and since when they work here, from now on. */
  | { op: 'work'; work: MockWork }
  /** The list answers as if nobody had been added yet. */
  | { op: 'clear' };

export interface State {
  people: Person[];
  groups: MockGroup[];
  failure: PeopleFailureMode | null;
  slow: { q: string; ms: number } | null;
  nobodyListed: boolean;
  mail: MockMail;
  jobs?: BackgroundJob[];
  webhooks?: MockWebhook[];
  mailSettings?: MailSettings['settings'];
  /** The made-up password of those settings. No answer has it. */
  mailPassword?: string;
  courseEmails?: CourseEmailsBody;
  reminders?: RemindersBody;
  /** The install has no key to seal a mail password with. */
  mailNeedsKey?: MailSettings['needsKey'];
  webKnown: boolean;
  /** As an install whose invites make each person's sign-in account. */
  makesAccounts: boolean;
  importHeld: boolean;
  importUnanswered: boolean;
  /** Nothing where the install does not manage its sign-in accounts. */
  importCodes: CodeState[] | null;
  ownFields?: MockOwnFields;
  work?: MockWork;
  /** Every people request served, as "METHOD path?query". */
  log: string[];
}

export interface Call {
  state: State;
  /** The caller's token: it names their copy of the organisation tree too. */
  token: string;
  /** Set when the people are only those of the caller's teams: the role over them is the access. */
  overUnits?: true;
  actorId: string;
  query: URLSearchParams;
  body: unknown;
}
export interface Route {
  method: string;
  pattern: RegExp;
  access: Permission;
  /** A role over a unit opens it too, for the people of that unit and below. */
  overUnits?: true;
  /** The body is a file, read as text. */
  file?: true;
  run: (call: Call, parts: string[]) => Answer | Promise<Answer>;
}

const BEARER = /^Bearer (.+)$/;
const NONCE = /~.*$/;
const callerOf = (token: string) => PEOPLE[token.replace(NONCE, '') as keyof typeof PEOPLE];
const CONTROL_PATH = '/__people/control';
const LOG_PATH = '/__people/log';
const states = new Map<string, State>();

const REFUSAL_CODES: Record<Refusal, SentCode> = {
  not_found: 'not_found',
  not_allowed: 'forbidden',
  above_actor: 'forbidden',
  role_above_actor: 'forbidden',
  deactivated: 'conflict',
  self: 'forbidden',
  own_admin_role: 'forbidden',
  last_holder: 'conflict',
  email_taken: 'conflict',
  email_fixed: 'conflict',
};

function stateFor(token: string): State {
  const known = states.get(token);
  if (known) {
    return known;
  }
  const isNew = callerOf(token) === PEOPLE['new-admin'];
  const people = [...seedPeople(), ...(isNew ? [newAdmin()] : [])];
  const fresh: State = {
    people,
    groups: seedGroups(people),
    failure: null,
    slow: null,
    nobodyListed: false,
    mail: 'sent',
    webKnown: true,
    makesAccounts: false,
    importHeld: false,
    importUnanswered: false,
    importCodes: null,
    log: [],
  };
  states.set(token, fresh);
  return fresh;
}

export const personaFailure = ({ status, code }: MockFailure): Answer => ({
  status,
  body: { error: { code, message: `mock ${code}`, requestId: BROKEN_REQUEST_ID } },
});
function shownRole(held: PersonRole, review: boolean): PersonRole {
  const { role, sources } = held;
  if (!review || role === 'admin' || role === 'it_admin' || !sources.includes(BY_HAND)) {
    return { role, sources };
  }
  const manualGrant = manualGrantOf(held);
  return { role, sources, ...(manualGrant === null ? {} : { manualGrant }) };
}

// Only someone still waiting to sign in holds an invite, whatever is kept about an earlier one.
const shown = (person: Person, review: boolean | string = false): Person => ({
  ...person,
  invite: person.status === 'invited' ? person.invite : null,
  roles: person.roles.map((held) => shownRole(held, review === true || review === held.role)),
  ...(review === true ? { adminGrantReview: adminReviewOf(person) } : {}),
});

const roleChanged = () =>
  failure('conflict', [{ path: 'query.grant', message: 'This role was given again' }]);

function answerOf(outcome: Outcome<'role_changed'>, status = 200): Answer {
  if (outcome.ok) {
    return { status, body: shown(outcome.person) };
  }
  return outcome.refused === 'role_changed'
    ? roleChanged()
    : failure(REFUSAL_CODES[outcome.refused]);
}
const sceneOf = (call: Call, permission: Permission): Scene => ({
  people: call.state.people,
  actorId: call.actorId,
  permission,
  now: new Date().toISOString(),
});

function mayReview(call: Call): boolean {
  const actor = call.state.people.find(({ id }) => id === call.actorId);
  const roles = actor?.roles.map(({ role }) => role) ?? [];
  return call.query.get('roleReview') === 'true' && permissionsOf(roles).includes(MANAGE_ROLES);
}

async function list(call: Call): Promise<Answer> {
  const filter = readQuery(call.query);
  if (!filter.ok) {
    return invalid(filter);
  }
  if (call.state.slow && call.state.slow.q === filter.value.q) {
    await wait(call.state.slow.ms);
  }
  const reviewRole = mayReview(call) ? filter.value.role : undefined;
  const people = call.state.nobodyListed
    ? []
    : call.state.people.map((person) => shown(person, reviewRole));
  const tree = treeNow(call.token);
  const units = unitsOf(callerOf(call.token));
  const asked = pickedByUnitRole({ tree, units }, people, filter.value.role);
  const { items, nextCursor } = listPeople(asked, filter.value);
  return {
    status: 200,
    body: { items: items.map((person) => listed(tree, units, person)), nextCursor },
  };
}

const MANAGE: Permission = 'people.manage';

/** The name, the email, the work and the company's own fields, all of it or nothing. */
function change(call: Call, id: string): Answer {
  const { rest: sentRest, work } = withoutWork(call.body);
  const { rest, own } = withoutOwnValues(sentRest);
  const person = call.state.people.find((candidate) => candidate.id === id);
  const before = person && structuredClone(person);
  const save = (given: { email?: string; displayName?: string }): Answer =>
    answerOf(updatePerson(sceneOf(call, MANAGE), id, given));
  const isMore =
    own.ownFields !== undefined || Object.values(work.given).some((value) => value !== undefined);
  const saved =
    isMore && Object.keys(rest).length === 0
      ? save({})
      : unlessMoved(person, rest, (sent) => withBody(readChanges(sent), save));
  if (saved.status !== 200) {
    return saved;
  }
  const refused = saveOwnValues(call.state, id, own) ?? saveWork(call.state, id, work);
  if (refused) {
    Object.assign(person ?? {}, before);
    return refused;
  }
  const body = {
    ...(saved.body as Person),
    ...ownValuesOf(call, id),
    ...shownWork(call.state, id),
  };
  return { status: 200, body };
}

const READ: Permission = 'people.read';
const MANAGE_ROLES: Permission = 'roles.manage';
const ONE = String.raw`\/people\/([^/]+)`;

function roleChange(
  call: Call,
  id: string,
  role: Parameters<typeof giveRole>[2],
  method: string,
): Answer {
  const scene = sceneOf(call, MANAGE_ROLES);
  if (method === 'PUT') {
    return answerOf(giveRole(scene, id, role));
  }
  const grant = call.query.get('grant');
  if (grant !== null && !readId(grant).ok) {
    return failure('validation_failed', [{ path: 'query.grant', message: 'Invalid grant' }]);
  }
  return answerOf(removeRole(scene, id, role, grant?.toLowerCase()));
}

function removeReviewedAdmin(call: Call, id: string): Answer {
  const parsed = RemoveAdminGrantsBody.safeParse(call.body);
  const detail = { path: ADMIN_GRANTS_CHANGED, message: 'Review the Admin role again' };
  if (!parsed.success) {
    return failure('validation_failed', [detail]);
  }
  const result = removeAdminGrants(sceneOf(call, MANAGE_ROLES), id, parsed.data.adminGrantReview);
  if (!result.ok) {
    return result.refused === 'admin_grants_changed'
      ? failure('conflict', [detail])
      : failure(REFUSAL_CODES[result.refused]);
  }
  return {
    status: 200,
    body: { ...shown(result.person), adminGrantReview: { admin: null, itAdmin: null } },
  };
}

const ROUTES: Route[] = [
  { method: 'GET', pattern: /^\/people$/, access: READ, overUnits: true, run: list },
  {
    method: 'POST',
    pattern: /^\/people$/,
    access: MANAGE,
    run: (call) =>
      withBody(readNewPerson(call.body), (given) =>
        answerOf(createPerson(sceneOf(call, MANAGE), given), 201),
      ),
  },
  {
    method: 'GET',
    pattern: new RegExp(`^${ONE}$`),
    access: READ,
    overUnits: true,
    run: (call, parts) =>
      withId(parts, (id) => {
        const person = call.state.people.find((candidate) => candidate.id === id);
        if (!person) {
          return failure('not_found');
        }
        const { teams } = listed(treeNow(call.token), unitsOf(callerOf(call.token)), person);
        const learning = learningNow(call.token, id);
        const ownFields = ownValuesOf(call, id);
        const actor = call.state.people.find((one) => one.id === call.actorId);
        const may = permissionsOf(actor?.roles.map(({ role }) => role) ?? []);
        const work = may.includes(MANAGE) ? shownWork(call.state, id) : {};
        return {
          status: 200,
          body: { ...shown(person, mayReview(call)), learning, teams, ...ownFields, ...work },
        };
      }),
  },
  {
    method: 'PATCH',
    pattern: new RegExp(`^${ONE}$`),
    access: MANAGE,
    run: (call, parts) => withId(parts, (id) => change(call, id)),
  },
  {
    method: 'POST',
    pattern: new RegExp(`^${ONE}\\/(deactivate|reactivate)$`),
    access: MANAGE,
    run: (call, parts) =>
      withId(parts, (id) => {
        const act = parts[1] === 'deactivate' ? deactivatePerson : reactivatePerson;
        return answerOf(act(sceneOf(call, MANAGE), id));
      }),
  },
  {
    method: 'GET',
    pattern: new RegExp(`^${ONE}\\/unit-roles$`),
    access: MANAGE_ROLES,
    run: (call, parts) =>
      withId(parts, (id) =>
        call.state.people.some((person) => person.id === id)
          ? { status: 200, body: unitRolesOf(treeNow(call.token), id) }
          : failure('not_found'),
      ),
  },
  {
    method: 'POST',
    pattern: new RegExp(`^${ONE}\\/roles\\/remove-admin$`),
    access: MANAGE_ROLES,
    run: (call, parts) => withId(parts, (id) => removeReviewedAdmin(call, id)),
  },
  ...(['PUT', 'DELETE'] as const).map((method): Route => ({
    method,
    pattern: new RegExp(`^${ONE}\\/roles\\/([^/]+)$`),
    access: MANAGE_ROLES,
    run: (call, parts) =>
      withId(parts, (id) =>
        withBody(readRole(parts[1] ?? ''), (role) => roleChange(call, id, role, method)),
      ),
  })),
  ...GROUP_ROUTES,
  ...INVITE_ROUTES,
  ...MAIL_ROUTES,
  ...JOB_ROUTES,
  ...WEBHOOK_ROUTES,
  ...COURSE_EMAIL_ROUTES,
  ...REMINDER_ROUTES,
  ...IMPORT_ROUTES,
  ...OWN_FIELD_ROUTES,
];

export function send(res: ServerResponse, { status, body }: Answer): void {
  const isFile = typeof body === 'string';
  const type = isFile ? 'text/csv; charset=utf-8' : 'application/json';
  res.writeHead(status, { 'content-type': type, 'x-request-id': BROKEN_REQUEST_ID });
  const text = isFile ? body : JSON.stringify(body);
  res.end(status === 204 ? undefined : text);
}

export async function readText(req: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(chunk as Buffer);
  }
  return Buffer.concat(chunks).toString('utf8');
}

export async function readJson(req: IncomingMessage): Promise<unknown> {
  const text = await readText(req);
  return text === '' ? {} : (JSON.parse(text) as unknown);
}

/** The commands that change how the routes answer, not who is there. True when it was one. */
function setAnswering(state: State, command: PeopleControl): boolean {
  if (command.op === 'fail') {
    state.failure = command.mode;
  } else if (command.op === 'mail') {
    state.mail = command.mode;
    state.mailNeedsKey = command.needsKey;
  } else if (command.op === 'web') {
    state.webKnown = command.known;
  } else if (command.op === 'accounts') {
    state.makesAccounts = command.made;
  } else if (command.op === 'holdImport') {
    state.importHeld = command.held;
  } else if (command.op === 'importUnanswered') {
    state.importUnanswered = true;
  } else if (command.op === 'importCodes') {
    state.importCodes = command.states;
  } else if (command.op === 'slow') {
    state.slow = { q: command.q, ms: command.ms };
  } else if (command.op === 'clear') {
    state.nobodyListed = true;
  } else {
    return false;
  }
  return true;
}

function control(state: State, command: PeopleControl): void {
  if (setAnswering(state, command)) {
    return;
  }
  if (command.op === 'work') {
    state.work = command.work;
  } else if (command.op === 'ownFields') {
    setOwnFields(state, command);
  } else if (command.op === 'remove') {
    state.people = state.people.filter((person) => person.id !== command.id);
  } else if (command.op === 'removeGroup') {
    state.groups = state.groups.filter((group) => group.id !== command.id);
  } else if (command.op === 'editGroup') {
    const group = state.groups.find((candidate) => candidate.id === command.id);
    Object.assign(group ?? {}, command.patch);
  } else if (command.op === 'edit') {
    const person = state.people.find((candidate) => candidate.id === command.id);
    Object.assign(person ?? {}, command.patch);
  }
}

async function answerControl(req: IncomingMessage, url: URL): Promise<Answer> {
  const token = url.searchParams.get('token') ?? '';
  const state = stateFor(token);
  if (url.pathname === LOG_PATH) {
    return { status: 200, body: { log: state.log } };
  }
  const command = (await readJson(req)) as PeopleControl;
  if (command.op === 'manages') {
    letManage(treeNow(token), state.people, command);
  } else {
    control(state, command);
  }
  return { status: 200, body: { status: 'ok' } };
}

export const tokenOf = (req: IncomingMessage): string =>
  BEARER.exec(req.headers.authorization ?? '')?.[1] ?? '';

export function whoCalls(req: IncomingMessage): { token: string; actorId: string } | MockFailure {
  const token = tokenOf(req);
  const key = token.replace(NONCE, '');
  if (Object.hasOwn(PEOPLE, key)) {
    return { token, actorId: PEOPLE[key as keyof typeof PEOPLE].id };
  }
  return Object.hasOwn(FAILURES, key)
    ? FAILURES[key as keyof typeof FAILURES]
    : { status: 401, code: 'unauthenticated' };
}

async function bodyOf({ method, file }: Route, req: IncomingMessage): Promise<unknown> {
  if (file) {
    return readText(req);
  }
  return method === 'POST' || method === 'PATCH' || method === 'PUT' ? readJson(req) : {};
}

async function run(
  route: Route,
  call: Call,
  parts: string[],
  req: IncomingMessage,
): Promise<Answer> {
  const me = call.state.people.find((person) => person.id === call.actorId);
  if (me?.status === 'deactivated') {
    return failure('deactivated');
  }
  if (!permissionsNow(call.token).includes(route.access) && !call.overUnits) {
    return failure('forbidden');
  }
  try {
    call.body = await bodyOf(route, req);
  } catch {
    return failure('bad_json');
  }
  return route.run(call, parts);
}

/** The people of the units a caller manages, or of one of them. Null for one who manages none. */
export function peopleOfUnits(token: string, only?: string): Person[] | null {
  const key = token.replace(NONCE, '');
  return Object.hasOwn(PEOPLE, key)
    ? peopleOverUnits(PEOPLE[key as keyof typeof PEOPLE], treeNow(token), only)
    : null;
}

/** For a caller who sees people only through a role over units: the call, with those people. */
function overUnits(route: Route, call: Call): Call {
  const mine = route.overUnits ? peopleOfUnits(call.token) : null;
  return mine ? { ...call, overUnits: true, state: { ...call.state, people: mine } } : call;
}

async function answer(req: IncomingMessage, url: URL): Promise<Answer | null> {
  const caller = whoCalls(req);
  if ('status' in caller) {
    return personaFailure(caller);
  }
  const state = stateFor(caller.token);
  state.log.push(`${req.method} ${url.pathname}${url.search}`);
  if (state.failure === 'down') {
    return null;
  }
  if (state.failure) {
    return failure(state.failure === 'broken' ? 'internal' : 'forbidden');
  }
  for (const route of ROUTES) {
    const parts = route.method === req.method ? route.pattern.exec(url.pathname) : null;
    if (parts) {
      const call: Call = { state, ...caller, query: url.searchParams, body: {} };
      const result = await run(route, overUnits(route, call), parts.slice(1), req);
      return state.importUnanswered && url.pathname === '/people/import' ? null : result;
    }
  }
  return failure('not_found');
}

const sameNames = (one: readonly string[], other: readonly string[]): boolean =>
  one.length === other.length && one.every((name) => other.includes(name));

/**
 * `/me` for a token whose test changed the signed-in person's own roles: the roles and
 * permissions as they are now. Otherwise the persona as written, unknown names and all.
 */
export function meNow(token: string, persona: MockPerson): MockPerson {
  const stored = states.get(token)?.people.find((person) => person.id === persona.id);
  const roles = stored?.roles.map((held) => held.role);
  return roles === undefined || sameNames(roles, persona.roles)
    ? persona
    : { ...persona, roles, permissions: permissionsOf(roles) };
}

/** The people of one token's organisation, for the other routes that name people. */
export const peopleNow = (token: string): Person[] => stateFor(token).people;
export const groupsNow = (token: string): MockGroup[] => stateFor(token).groups;
export const ownFieldsNow = (token: string): OwnField[] => stateFor(token).ownFields?.fields ?? [];

/** What the signed-in person may do, as `/me` says it for this token. */
export function permissionsNow(token: string): string[] {
  const key = token.replace(NONCE, '');
  return Object.hasOwn(PEOPLE, key)
    ? meNow(token, PEOPLE[key as keyof typeof PEOPLE]).permissions
    : [];
}

/** The company of whoever holds this token. */
export function companyOf(token: string): string | undefined {
  const key = token.replace(NONCE, '');
  return Object.hasOwn(PEOPLE, key) ? PEOPLE[key as keyof typeof PEOPLE].organisationId : undefined;
}

/** The people and groups routes, which share one organisation per token. */
export const isPeoplePath = (pathname: string): boolean =>
  /^\/(?:people|groups|own-fields|invites|mail|admin\/jobs|admin\/webhooks|admin\/mail|admin\/course-emails|admin\/reminders)(?:\/|$)/.test(
    pathname,
  ) || pathname.startsWith('/__people/');

/** Answers one people request, or one of a test's control requests. */
export async function answerPeople(
  req: IncomingMessage,
  res: ServerResponse,
  url: URL,
): Promise<void> {
  const token = tokenOf(req);
  if (token.replace(NONCE, '') === UNREACHABLE) {
    req.socket.destroy();
    return;
  }
  const isControl = url.pathname === CONTROL_PATH || url.pathname === LOG_PATH;
  const result = isControl ? await answerControl(req, url) : await answer(req, url);
  if (result === null) {
    req.socket.destroy();
  } else {
    send(res, result);
  }
}
