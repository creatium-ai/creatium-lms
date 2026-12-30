// The company's own fields about people. There are none until a test sets them.
import { OwnFieldsQuery, type OwnField, type OwnValue } from '@open-lms/contracts';
import { failure, type Answer } from './answers.ts';
import type { Call, Route, State } from './people.ts';
import { permissionsOf } from './people-rules.ts';

export interface MockOwnFields {
  /** In the company's order. */
  fields: OwnField[];
  /** What people have in them, by the id of the person. */
  values: Record<string, OwnValue[]>;
}

/** Stands for the fields and their order. Nothing here checks it yet. */
const ORDER = '0123456789abcdef';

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
    body: { items: seen(call), ...(seesAll(call) && { order: ORDER }) },
  };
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

export const OWN_FIELD_ROUTES: Route[] = [
  { method: 'GET', pattern: /^\/own-fields$/, access: 'people.read', overUnits: true, run: list },
];
