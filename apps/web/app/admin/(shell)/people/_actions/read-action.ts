import {
  AdminGrantReview,
  PersonChangesBody,
  RemovePersonRoleQuery,
  Role,
} from '@open-lms/contracts';
import { z } from 'zod';
import type { PersonAction } from '../_person/rules';
import type { ChangeResult } from './change';
import { FIELDS, isWorkKey, type EditKey, type Field } from './fields';
import { ownKeyAt } from './own-refusals';

export const FAILED = { kind: 'failed', requestId: null } as const;
const BODY_PREFIX = 'body.';

// A server action can be called with anything, so what arrives is read like any other input.
export const Action = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('edit'), changes: z.unknown() }),
  z.strictObject({ kind: z.literal('deactivate') }),
  z.strictObject({ kind: z.literal('reactivate') }),
  z.strictObject({ kind: z.literal('give_role'), role: Role }),
  z.strictObject({
    kind: z.literal('remove_role'),
    role: Role,
    mode: z.enum(['current', 'reviewed']).default('current'),
    ...RemovePersonRoleQuery.shape,
    adminGrantReview: AdminGrantReview.optional(),
  }),
]);

const isField = (name: string): name is Field => (FIELDS as readonly string[]).includes(name);

/** The fields a refused input names, or null when any of it cannot be put on a field. */
function placed(names: readonly string[]): Field[] | null {
  const allKnown = names.length > 0 && names.every(isField);
  return allKnown ? FIELDS.filter((field) => names.includes(field)) : null;
}

export const invalid = (
  names: readonly string[],
): { kind: 'invalid'; fields: Field[] } | typeof FAILED => {
  const fields = placed(names);
  return fields ? { kind: 'invalid', fields } : FAILED;
};
export const issueNames = (error: z.ZodError): string[] =>
  error.issues.map((issue) => issue.path.join('.'));
export const apiNames = (paths: readonly string[]): string[] =>
  paths.map((path) => (path.startsWith(BODY_PREFIX) ? path.slice(BODY_PREFIX.length) : path));

/** The same for an edit, which can also name their work or one of the company's own fields. */
export function invalidEdit(names: readonly string[], changes: unknown): ChangeResult {
  const keyAt = (name: string): EditKey | undefined =>
    isWorkKey(name) ? name : ownKeyAt(name, changes);
  const own = names.flatMap((name) => keyAt(name) ?? []);
  const others = names.filter((name) => keyAt(name) === undefined);
  const fields = others.length > 0 ? placed(others) : [];
  return fields && own.length > 0
    ? { kind: 'invalid', fields: [...fields, ...new Set(own)] }
    : invalid(names);
}

export function readAction(raw: z.infer<typeof Action>): PersonAction | ChangeResult {
  if (raw.kind !== 'edit') {
    return raw;
  }
  const changes = PersonChangesBody.safeParse(raw.changes);
  return changes.success
    ? { kind: 'edit', changes: changes.data }
    : invalidEdit(issueNames(changes.error), raw.changes);
}

export const isAction = (read: PersonAction | ChangeResult): read is PersonAction =>
  read.kind !== 'invalid' && read.kind !== 'failed';
