import { createHash } from 'node:crypto';
import { type ImportChange } from '@open-lms/contracts';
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

/** What the ids in a change stand for. */
export interface Names {
  team: (id: string) => string;
  ownFields: readonly OwnFieldRow[];
}

const textOf = ({ options }: OwnFieldRow, value: Value): string =>
  options.find(({ id }) => id === value)?.name ?? String(value);

const ownShown = ({ ownFields = [] }: ImportedChange, fields: readonly OwnFieldRow[]) =>
  fields.flatMap((field) =>
    ownFields
      .filter(({ id }) => id === field.id)
      .map(({ was, value }) => ({
        what: 'own_field' as const,
        field: field.name,
        from: was === null ? [] : [textOf(field, was)],
        to: [textOf(field, value)],
      })),
  );

/** The same for a person to read, with every role they have before and after. */
export function changesShown(change: ImportedChange, names: Names): ImportChange[] {
  const { before, displayName, role, unitId } = change;
  const { roles } = before;
  const name = before.displayName === null ? [] : [before.displayName];
  return [
    ...(displayName === undefined
      ? []
      : [{ what: 'name' as const, from: name, to: [displayName] }]),
    ...(unitId
      ? [{ what: 'team' as const, from: before.unitIds.map(names.team), to: [names.team(unitId)] }]
      : []),
    ...(role ? [{ what: 'role' as const, from: roles, to: [...roles, role] }] : []),
    ...ownShown(change, names.ownFields),
  ];
}
