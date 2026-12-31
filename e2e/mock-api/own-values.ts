// Saving what a person has in the company's own fields, by the rules of the real API and in its
// order (packages/db/src/own-fields/values-write.ts). A refusal names the place in what was sent.
import {
  OWN_VALUE_PROBLEMS,
  OwnValueChanges,
  OwnValuesSeen,
  type OwnField,
  type OwnValue,
} from '@open-lms/contracts';
import { failure, type Answer } from './answers.ts';
import type { State } from './people.ts';

type Value = OwnValue['value'] | null;
interface Given {
  id: string;
  value: Value;
}
interface Body {
  ownFields?: unknown;
  was?: { ownFields?: unknown };
}

const NUMBER = /^-?\d{1,11}(\.\d{1,4})?$/;
const DAY = /^[1-9]\d{3}-\d\d-\d\d$/;

function fits({ kind }: OwnField, value: Value): boolean {
  if (value === null) {
    return true;
  }
  return kind === 'number'
    ? typeof value === 'number' && NUMBER.test(String(value))
    : typeof value === 'string' && (kind !== 'date' || DAY.test(value));
}

const inList = ({ kind, options }: OwnField, value: Value): boolean =>
  kind !== 'choice' || value === null || options.some(({ id }) => id === value);

const alike = (one: Value, other: Value): boolean =>
  one !== null && String(one).toLowerCase() === String(other).toLowerCase();

const P = OWN_VALUE_PROBLEMS;

type Values = Record<string, OwnValue[]>;
const heldBy = (values: Values, person: string, id: string): Value =>
  values[person]?.find((one) => one.id === id)?.value ?? null;

interface Check {
  code: 'conflict' | 'validation_failed';
  /** The last detail of a conflict. */
  why?: string;
  isRefused: (given: Given) => boolean;
}

/** What can be wrong with a value, in the order in which the real API looks. */
function checksOf({ ownFields }: State, personId: string, seen: readonly Given[]): Check[] {
  const { fields = [], values = {} } = ownFields ?? {};
  const fieldOf = (id: string) => fields.find((field) => field.id === id);
  const breaks = (rule: (field: OwnField, value: Value) => boolean) => (given: Given) => {
    const field = fieldOf(given.id);
    return field !== undefined && !rule(field, given.value);
  };
  const isMoved = ({ id, value }: Given): boolean => {
    const was = seen.find((one) => one.id === id);
    return was !== undefined && ![was.value, value].includes(heldBy(values, personId, id));
  };
  const isTaken = ({ id, value }: Given): boolean =>
    fieldOf(id)?.isUnique === true &&
    Object.keys(values).some(
      (other) => other !== personId && alike(value, heldBy(values, other, id)),
    );
  return [
    { code: 'conflict', why: P.fieldGone, isRefused: ({ id }) => fieldOf(id) === undefined },
    { code: 'conflict', why: P.changedSince, isRefused: isMoved },
    { code: 'validation_failed', isRefused: breaks(fits) },
    { code: 'conflict', why: P.choiceGone, isRefused: breaks(inList) },
    { code: 'conflict', why: P.taken, isRefused: isTaken },
  ];
}

function store(state: State, personId: string, given: readonly Given[]): void {
  const { values = {}, ...own } = state.ownFields ?? { fields: [] };
  const kept = (values[personId] ?? []).filter(({ id }) => !given.some((one) => one.id === id));
  const filled = given.filter((one): one is OwnValue => one.value !== null);
  state.ownFields = { ...own, values: { ...values, [personId]: [...kept, ...filled] } };
}

/** Saves the values of a request, or says why not. Null: there is nothing to refuse. */
export function saveOwnValues(state: State, personId: string, body: Body): Answer | null {
  if (body.ownFields === undefined) {
    return null;
  }
  const sent = OwnValueChanges.safeParse(body.ownFields);
  const seen = OwnValuesSeen.safeParse(body.was?.ownFields ?? []);
  if (!sent.success || !seen.success) {
    return failure('validation_failed', [{ path: 'body.ownFields', message: 'mock' }]);
  }
  for (const { code, why, isRefused } of checksOf(state, personId, seen.data)) {
    const details = sent.data.flatMap((given, n) =>
      isRefused(given) ? [{ path: `body.ownFields.${n}.value`, message: 'mock' }] : [],
    );
    if (details.length > 0) {
      return failure(code, [...details, ...(why ? [{ path: why, message: 'mock' }] : [])]);
    }
  }
  store(state, personId, sent.data);
  return null;
}

/** The rest of the request, as the other rules read it. */
export function withoutOwnValues(body: unknown): { rest: Record<string, unknown>; own: Body } {
  const { ownFields, was, ...rest } = (body ?? {}) as Body & Record<string, unknown>;
  const { ownFields: seen, ...others } = was ?? {};
  const own = { ownFields, was: { ownFields: seen } };
  return { rest: Object.keys(others).length > 0 ? { ...rest, was: others } : rest, own };
}
