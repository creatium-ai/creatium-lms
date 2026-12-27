import { createHash } from 'node:crypto';
import { type ImportChange } from '@open-lms/contracts';
import { type ImportedChange } from '@open-lms/db';

/**
 * Stands for these changes and no others: who, what each thing is now, and what it becomes. The
 * check hands it out, and the import makes the changes only when it is given back.
 */
export function changesKey(changes: readonly ImportedChange[]): string {
  const said = changes.map(({ before, displayName, role, unitId }) => [
    before.id,
    displayName === undefined ? null : [before.displayName, displayName],
    role === undefined ? null : [[...before.roles].sort(), role],
    unitId === undefined ? null : [before.unitIds, unitId],
  ]);
  return createHash('sha256').update(JSON.stringify(said)).digest('hex');
}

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
