import { createHash } from 'node:crypto';
import { type ImportChange, type ImportOwnChange } from '@open-lms/contracts';
import { type ImportedChange, type OwnFieldRow, type Value } from '@open-lms/db';

/**
 * Stands for these changes and no others: who, what each thing is now, and what it becomes. The
 * check hands it out, and the import makes the changes only when it is given back.
 */
export function changesKey(changes: readonly ImportedChange[]): string {
  const hash = createHash('sha256');
  // One at a time: together they are a text several times as long as the file.
  for (const [at, change] of changes.entries()) {
    const { before, displayName, role, unitId, ownFields = [], work } = change;
    const said = [
      before.id,
      displayName === undefined ? null : [before.displayName, displayName],
      role === undefined ? null : [[...before.roles].sort(), role],
      unitId === undefined ? null : [before.unitIds, unitId],
      ...ownFields.map(({ id, was, value }) => [id, was, value]),
      // Only then: a check made before there was such a column still stands for the same.
      ...(work ? [[before.work ?? null, work]] : []),
    ];
    hash.update(`${at === 0 ? '[' : ','}${JSON.stringify(said)}`);
  }
  return hash.update(changes.length === 0 ? '[]' : ']').digest('hex');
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

/** What becomes of the direct manager and the start date. `manager` is the cell of the line. */
function workShown({ before, work }: ImportedChange, manager: string): ImportChange[] {
  const has = before.work;
  return [
    ...(work?.manager
      ? [
          {
            what: 'direct_manager' as const,
            from: has?.manager ? [has.manager.name] : [],
            to: [manager],
          },
        ]
      : []),
    ...(work?.startDate
      ? [
          {
            what: 'start_date' as const,
            from: has?.startDate ? [has.startDate] : [],
            to: [work.startDate],
          },
        ]
      : []),
  ];
}

/** The same for a person to read, with every role they have before and after. */
export function changesShown(
  change: ImportedChange,
  teamName: (id: string) => string,
  manager = '',
): ImportChange[] {
  const { before, displayName, role, unitId } = change;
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
    ...workShown(change, manager),
  ];
}
