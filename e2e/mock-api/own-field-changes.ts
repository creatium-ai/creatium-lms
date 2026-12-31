// Changing and deleting a field of the company's own. What people would lose is asked for first.
import { createHash } from 'node:crypto';
import {
  isReservedOwnFieldName,
  OwnFieldChangesBody,
  OwnFieldSeen,
  type OwnField,
} from '@open-lms/contracts';
import { failure, withId, type Answer } from './answers.ts';
import type { Call, Route, State } from './people.ts';

type Options = OwnField['options'];
interface Held {
  person: string;
  value: string;
}

const at = (path: string) => [{ path, message: 'mock' }];

/** Who has something in a field, or one of these choices of it. */
const heldIn = ({ ownFields }: State, id: string, options?: readonly string[]): Held[] =>
  Object.entries(ownFields?.values ?? {}).flatMap(([person, values]) =>
    values
      .filter((one) => one.id === id && (!options || options.includes(String(one.value))))
      .map((one) => ({ person, value: String(one.value) })),
  );

/** Stands for exactly these people. Null for nobody. */
const hashOf = (held: readonly Held[]): string | null =>
  held.length === 0
    ? null
    : createHash('sha256')
        .update(JSON.stringify(held.map(({ person, value }) => [person, value]).sort()))
        .digest('hex');

/** Refused with how many they are, unless the sender saw exactly these people. */
function askFirst(held: readonly Held[], seen: string | undefined): Answer | null {
  const hash = hashOf(held);
  return hash === null || hash === seen
    ? null
    : failure('conflict', [...at('people'), { path: 'seenPeopleHash', message: hash }]);
}

const fieldOf = ({ ownFields }: State, id: string): OwnField | undefined =>
  ownFields?.fields.find((field) => field.id === id);

function use({ state }: Call, id: string): Answer {
  const field = fieldOf(state, id);
  if (!field) {
    return failure('not_found');
  }
  const held = heldIn(state, id);
  const options = field.options
    .map((option) => ({ id: option.id, people: heldIn(state, id, [option.id]).length }))
    .filter(({ people }) => people > 0);
  return { status: 200, body: { people: held.length, peopleHash: hashOf(held), options } };
}

/** Takes what these people have away, and leaves `fields`. */
function leave(state: State, fields: OwnField[], id: string, isLost: (value: string) => boolean) {
  const own = state.ownFields ?? { fields: [], values: {} };
  const values = Object.fromEntries(
    Object.entries(own.values).map(([person, all]) => [
      person,
      all.filter((one) => one.id !== id || !isLost(String(one.value))),
    ]),
  );
  state.ownFields = { ...own, fields, values };
}

type Changes = OwnFieldChangesBody;

function whyNot(
  state: State,
  field: OwnField,
  { revision, name, options }: Changes,
): Answer | null {
  const { fields = [] } = state.ownFields ?? {};
  if (revision !== field.revision) {
    return failure('conflict');
  }
  if (name !== undefined && isReservedOwnFieldName('person', name)) {
    return failure('validation_failed', at('body.name'));
  }
  const isTaken = fields.some(
    (other) => other.id !== field.id && other.name.toLowerCase() === name?.toLowerCase(),
  );
  if (isTaken) {
    return failure('conflict', at('body.name'));
  }
  const isThere = (id: string) => field.options.some((option) => option.id === id);
  return options?.some(({ id }) => id !== undefined && !isThere(id))
    ? failure('conflict', at('body.options'))
    : null;
}

function changed(field: OwnField, { name, options, isUnique, managersSee }: Changes): OwnField {
  const list: Options = (options ?? []).map((one) => ({
    id: one.id ?? one.key ?? '',
    name: one.name,
  }));
  return {
    ...field,
    name: name ?? field.name,
    options: options ? list : field.options,
    isUnique: isUnique ?? field.isUnique,
    managersSee: managersSee ?? field.managersSee,
  };
}

function change({ state, body }: Call, id: string): Answer {
  const input = OwnFieldChangesBody.safeParse(body);
  const field = fieldOf(state, id);
  if (!input.success || !field) {
    return failure(field ? 'validation_failed' : 'not_found', field && at('body'));
  }
  const next = changed(field, input.data);
  // The same change sent again after a lost answer is no second one.
  if (JSON.stringify(next) === JSON.stringify(field)) {
    return { status: 200, body: field };
  }
  const lost = field.options
    .filter((option) => next.options.every((one) => one.id !== option.id))
    .map((option) => option.id);
  const refused =
    whyNot(state, field, input.data) ??
    askFirst(heldIn(state, id, lost), input.data.seenPeopleHash);
  if (refused) {
    return refused;
  }
  const saved = { ...next, revision: field.revision + 1 };
  const fields = (state.ownFields?.fields ?? []).map((one) => (one.id === id ? saved : one));
  leave(state, fields, id, (value) => lost.includes(value));
  return { status: 200, body: saved };
}

function remove({ state, query }: Call, id: string): Answer {
  const seen = OwnFieldSeen.safeParse(Object.fromEntries(query));
  const field = fieldOf(state, id);
  if (!seen.success || !field) {
    return failure(field ? 'validation_failed' : 'not_found');
  }
  const refused =
    seen.data.revision === field.revision
      ? askFirst(heldIn(state, id), seen.data.seenPeopleHash)
      : failure('conflict');
  if (refused) {
    return refused;
  }
  const fields = (state.ownFields?.fields ?? []).filter((one) => one.id !== id);
  leave(state, fields, id, () => true);
  return { status: 204, body: null };
}

const ONE = /^\/own-fields\/([^/]+)$/;
const access = 'org.manage';
const withField =
  (act: (call: Call, id: string) => Answer): Route['run'] =>
  (call, parts) =>
    withId(parts, (id) => act(call, id));

export const OWN_FIELD_CHANGES: Route[] = [
  { method: 'GET', pattern: /^\/own-fields\/([^/]+)\/use$/, access, run: withField(use) },
  { method: 'PATCH', pattern: ONE, access, run: withField(change) },
  { method: 'DELETE', pattern: ONE, access, run: withField(remove) },
];
