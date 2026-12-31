// The company's own fields about people. There are none until a test sets them.
import { createHash, randomUUID } from 'node:crypto';
import {
  isReservedOwnFieldName,
  NewOwnFieldBody,
  OWN_FIELD_LIMITS,
  OWN_FIELD_MADE_OTHERWISE,
  OwnFieldOrderBody,
  OwnFieldsQuery,
  type OwnField,
  type OwnValue,
} from '@open-lms/contracts';
import { failure, type Answer } from './answers.ts';
import { OWN_FIELD_CHANGES } from './own-field-changes.ts';
import type { Call, Route, State } from './people.ts';
import { permissionsOf } from './people-rules.ts';

export interface MockOwnFields {
  /** In the company's order. */
  fields: OwnField[];
  /** What people have in them, by the id of the person. */
  values: Record<string, OwnValue[]>;
  /** The id of the field that each key made. */
  made?: Record<string, string>;
  /** One more after each move, so an order that was put back is still another one. */
  moves?: number;
}

const NONE: MockOwnFields = { fields: [], values: {} };
const kept = ({ ownFields = NONE }: State): MockOwnFields => ownFields;

/** Stands for the fields and their order. */
const orderOf = ({ fields, moves = 0 }: MockOwnFields): string =>
  createHash('sha256')
    .update(JSON.stringify([moves, fields.map(({ id }) => id)]))
    .digest('hex')
    .slice(0, 16);

/** Whoever may change people sees every field, and everybody else those an admin opened. */
function seesAll({ state, actorId, overUnits }: Call): boolean {
  const caller = state.people.find(({ id }) => id === actorId);
  const roles = caller?.roles.map(({ role }) => role) ?? [];
  return !overUnits && permissionsOf(roles).includes('people.manage');
}

const seen = (call: Call): OwnField[] =>
  (call.state.ownFields?.fields ?? []).filter((field) => field.managersSee || seesAll(call));

function list(call: Call): Answer {
  if (!OwnFieldsQuery.safeParse(Object.fromEntries(call.query)).success) {
    return failure('validation_failed');
  }
  return {
    status: 200,
    body: { items: seen(call), ...(seesAll(call) && { order: orderOf(kept(call.state)) }) },
  };
}

const at = (path: string) => [{ path, message: 'mock' }];
const sameName = (one: string, other: string): boolean => one.toLowerCase() === other.toLowerCase();

const PARTS = ['name', 'kind', 'isUnique', 'managersSee'] as const;
type New = Omit<NewOwnFieldBody, 'key'>;

/** For a key that was sent before: the field it made, when that is still there as it was asked for. */
function madeBefore(field: OwnField | undefined, { options = [], ...given }: New): Answer {
  if (!field) {
    return failure('conflict', at('body.key'));
  }
  const isSame =
    PARTS.every((part) => field[part] === given[part]) &&
    field.options.map(({ name }) => name).join('\n') === options.join('\n');
  return isSame ? { status: 201, body: field } : failure('conflict', at(OWN_FIELD_MADE_OTHERWISE));
}

function create({ state, body }: Call): Answer {
  const input = NewOwnFieldBody.safeParse(body);
  if (!input.success) {
    return failure('validation_failed', at('body'));
  }
  const { key = randomUUID(), options = [], ...given } = input.data;
  const own = kept(state);
  const before = own.made?.[key];
  if (before !== undefined) {
    return madeBefore(
      own.fields.find(({ id }) => id === before),
      input.data,
    );
  }
  if (isReservedOwnFieldName('person', given.name)) {
    return failure('validation_failed', at('body.name'));
  }
  if (own.fields.length >= OWN_FIELD_LIMITS.fields) {
    return failure('conflict', at('limit'));
  }
  if (own.fields.some(({ name }) => sameName(name, given.name))) {
    return failure('conflict', at('body.name'));
  }
  const id = randomUUID();
  const choices = options.map((name) => ({ id: randomUUID(), name }));
  const field: OwnField = { ...given, id, options: choices, revision: 0 };
  const made = { ...own.made, [key]: id };
  state.ownFields = { ...own, fields: [...own.fields, field], made };
  return { status: 201, body: field };
}

function order({ state, body }: Call): Answer {
  const input = OwnFieldOrderBody.safeParse(body);
  if (!input.success) {
    return failure('validation_failed', at('body'));
  }
  const own = kept(state);
  const { seenOrder, ids } = input.data;
  const isThere = ids.join() === own.fields.map(({ id }) => id).join();
  const fields = ids.flatMap((id) => own.fields.find((field) => field.id === id) ?? []);
  if (!isThere && (seenOrder !== orderOf(own) || fields.length !== own.fields.length)) {
    return failure('conflict');
  }
  if (!isThere) {
    state.ownFields = { ...own, fields, moves: (own.moves ?? 0) + 1 };
  }
  return { status: 200, body: { items: fields, order: orderOf(kept(state)) } };
}

/** What a person has in the fields the caller may see. Left out when there is no such field. */
export function ownValuesOf(call: Call, personId: string): { ownFields?: OwnValue[] } {
  const ids = seen(call).map(({ id }) => id);
  const values = call.state.ownFields?.values[personId] ?? [];
  return ids.length === 0 ? {} : { ownFields: values.filter(({ id }) => ids.includes(id)) };
}

export const setOwnFields = (state: State, { fields, values }: MockOwnFields): void => {
  state.ownFields = { fields, values };
};

const FIELDS = /^\/own-fields$/;
const access = 'org.manage';

export const OWN_FIELD_ROUTES: Route[] = [
  { method: 'GET', pattern: FIELDS, access: 'people.read', overUnits: true, run: list },
  { method: 'POST', pattern: FIELDS, access, run: create },
  { method: 'PUT', pattern: /^\/own-fields\/order$/, access, run: order },
  ...OWN_FIELD_CHANGES,
];
