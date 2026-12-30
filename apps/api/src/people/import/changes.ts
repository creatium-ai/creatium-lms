import { createHash } from 'node:crypto';
import { type ImportChange, type ImportOwnChange } from '@open-lms/contracts';
import { type ImportedChange, type OwnFieldRow, type Value } from '@open-lms/db';

/**
 * Stands for these changes and no others: who, what each thing is now, and what it becomes. The
 * check hands it out, and the import makes the changes only when it is given back.
 */
export function changesKey(changes: readonly ImportedChange[]): string {
  const said = changes.map(({ before, displayName, role, unitId, ownFields = [] }) => [
    before.id,
    displayName === undefined ? null : [before.displayName, displayName],
    role === undefined ? null : [[...before.roles].sort(), role],
    unitId === undefined ? null : [before.unitIds, unitId],
    ...ownFields.map(({ id, was, value }) => [id, was, value]),
  ]);
  return createHash('sha256').update(JSON.stringify(said)).digest('hex');
}

const textOf = ({ options }: OwnFieldRow, value: Value): string =>
  options.find(({ id }) => id === value)?.name ?? String(value);

/** What becomes of own fields. `fields` are those of the file, in its order. */
export const ownChangesShown = (
  { ownFields = [] }: ImportedChange,
  fields: readonly OwnFieldRow[],
): ImportOwnChange[] =>
  fields.flatMap((field, at) =>
    ownFields
      .filter(({ id }) => id === field.id)
      .map(({ was, value }): ImportOwnChange => [
        at,
        was === null ? null : textOf(field, was),
        textOf(field, value),
      ]),
  );

/** The same for a person to read, with every role they have before and after. */
export function changesShown(
  { before, displayName, role, unitId }: ImportedChange,
  teamName: (id: string) => string,
): ImportChange[] {
  const { roles } = before;
  const name = before.displayName === null ? [] : [before.displayName];
  return [
    ...(displayName === undefined
      ? []
      : [{ what: 'name' as const, from: name, to: [displayName] }]),
    ...(unitId
      ? [{ what: 'team' as const, from: before.unitIds.map(teamName), to: [teamName(unitId)] }]
      : []),
    ...(role ? [{ what: 'role' as const, from: roles, to: [...roles, role] }] : []),
  ];
}
