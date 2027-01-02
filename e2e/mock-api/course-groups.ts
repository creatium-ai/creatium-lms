// The groups inside one course: the same paths, permissions, statuses and shapes as the real API
// (apps/api/src/routes/course-groups.ts). A course has none until a test makes one, and each token
// has its own.
import { randomUUID } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  ChangeCourseGroupBody,
  ChangeCourseGroupSetBody,
  NewCourseGroupBody,
  NewCourseGroupSetBody,
  SplitCourseBody,
  SplitCourseQuery,
  type CourseGroups,
} from '@open-lms/contracts';
import { courseNow, enrolledNow, pageOf } from './admin-courses.ts';
import { failure, type Answer } from './answers.ts';
import { groupsIn, storeOf, type Group, type GroupSet, type Store } from './course-groups-store.ts';
import type { Enrolled } from './courses-data.ts';
import { permissionsNow, personaFailure, readJson, send, whoCalls } from './people.ts';

interface Call {
  store: Store;
  people: Enrolled[];
  query: URLSearchParams;
  body: unknown;
}

const PATH = /^\/courses\/([^/]+)\/(groups|group-people|group-split|group-sets)(?:\/([^/]+))?$/;

const ok = (body: unknown, status = 200): Answer => ({ status, body });
const nameOf = (row: Enrolled): string => row.displayName ?? row.email ?? '';

function listsOf(store: Store): CourseGroups {
  return {
    groups: store.groups.map(({ id, name, people }) => ({ id, name, people: people.length })),
    sets: store.sets.map((set) => ({
      ...set,
      people: new Set(groupsIn(store, set).flatMap(({ people }) => people)).size,
    })),
  };
}

const peopleBody = (rows: Enrolled[]) =>
  rows.map(({ userId, displayName, email }) => ({ id: userId, displayName, email: email ?? '' }));

function findPeople({ store, people, query }: Call): Answer {
  const text = (query.get('q') ?? '').toLowerCase();
  const group = store.groups.find(({ id }) => id === query.get('groupId'));
  const found = people.filter((row) => `${nameOf(row)} ${row.email}`.toLowerCase().includes(text));
  return pageOf(
    peopleBody(found).map((person) => ({
      ...person,
      inGroup: group?.people.includes(person.id) ?? false,
    })),
    query,
  );
}

function addGroup({ store, body }: Call): Answer {
  const read = NewCourseGroupBody.safeParse(body);
  if (!read.success) {
    return failure('validation_failed');
  }
  const { name, personIds } = read.data;
  if (store.groups.some((one) => one.name.toLowerCase() === name.toLowerCase())) {
    return failure('conflict', [{ path: 'name_taken', message: 'Taken' }]);
  }
  const id = randomUUID();
  store.groups.push({ id, name, people: personIds });
  return ok({ id }, 201);
}

function changeGroup({ body }: Call, group: Group): Answer {
  const read = ChangeCourseGroupBody.safeParse(body);
  if (!read.success) {
    return failure('validation_failed');
  }
  const { name = group.name, add = [], remove = [] } = read.data;
  group.name = name;
  group.people = [...new Set([...group.people, ...add])].filter((id) => !remove.includes(id));
  return ok({ id: group.id });
}

function split({ store, people, query, body }: Call, method: string): Answer {
  if (method === 'GET') {
    const into = SplitCourseQuery.parse({ into: query.get('into') }).into;
    const groups = Array.from({ length: into }, (_, at) => ({
      name: `Group ${at + 1}`,
      people: peopleBody(people.filter((_row, index) => index % into === at)),
    }));
    return ok({ groups });
  }
  const { groups } = SplitCourseBody.parse(body);
  store.groups.push(
    ...groups.map(({ name, personIds }) => ({ id: randomUUID(), name, people: personIds })),
  );
  return ok(listsOf(store), 201);
}

/** What an author can choose for a lesson, and how many people are in none of its groups. */
function choicesOf({ store, people }: Call): Answer {
  const items = store.sets.map((set) => {
    const inSet = groupsIn(store, set).flatMap((group) => group.people);
    const withoutGroup = people.filter(({ userId }) => !inSet.includes(userId)).length;
    return { id: set.id, name: set.name, withoutGroup };
  });
  return ok({ items });
}

function addSet({ store, body }: Call): Answer {
  const id = randomUUID();
  store.sets.push({ id, ...NewCourseGroupSetBody.parse(body) });
  return ok({ id }, 201);
}

function changeSet({ body }: Call, set: GroupSet): Answer {
  const { was: _was, ...change } = ChangeCourseGroupSetBody.parse(body);
  Object.assign(set, change);
  return ok({ id: set.id });
}

/** A change of one group or set by its id, or its deletion. */
function onOne<T extends { id: string }>(
  call: Call,
  list: T[],
  asked: { id: string; method: string; change: (call: Call, one: T) => Answer },
): Answer {
  const at = list.findIndex(({ id }) => id === asked.id);
  if (at === -1) {
    return failure('not_found');
  }
  if (asked.method === 'DELETE') {
    list.splice(at, 1);
    return ok(null, 204);
  }
  return asked.change(call, list[at]!);
}

function answerTo(call: Call, what: string, id: string | undefined, method: string): Answer {
  const { store } = call;
  switch (what) {
    case 'group-people':
      return findPeople(call);
    case 'group-split':
      return split(call, method);
    case 'group-sets':
      if (id === undefined) {
        return method === 'GET' ? choicesOf(call) : addSet(call);
      }
      return onOne(call, store.sets, { id, method, change: changeSet });
    default:
      if (id !== undefined) {
        return onOne(call, store.groups, { id, method, change: changeGroup });
      }
      return method === 'GET' ? ok(listsOf(store)) : addGroup(call);
  }
}

export const isCourseGroupsPath = (pathname: string): boolean => PATH.test(pathname);

/** Why the caller gets no answer, if they get none. */
function refusalOf(token: string, courseId: string, isReading: boolean): Answer | null {
  if (!isReading && !permissionsNow(token).includes('enrolments.manage')) {
    return failure('forbidden');
  }
  return courseNow(token, courseId) ? null : failure('not_found');
}

const byName = (one: Enrolled, other: Enrolled): number => nameOf(one).localeCompare(nameOf(other));

export async function answerCourseGroups(
  req: IncomingMessage,
  res: ServerResponse,
  url: URL,
): Promise<void> {
  const caller = whoCalls(req);
  if ('status' in caller) {
    return send(res, personaFailure(caller));
  }
  const { token } = caller;
  const [, courseId = '', what = '', id] = PATH.exec(url.pathname) ?? [];
  const method = req.method ?? 'GET';
  const refusal = refusalOf(token, courseId, what === 'groups' && method === 'GET');
  if (refusal) {
    return send(res, refusal);
  }
  const call: Call = {
    store: storeOf(token, courseId),
    people: enrolledNow(token, courseId).sort(byName),
    query: url.searchParams,
    body: ['POST', 'PATCH'].includes(method) ? await readJson(req) : undefined,
  };
  send(res, answerTo(call, what, id, method));
}
