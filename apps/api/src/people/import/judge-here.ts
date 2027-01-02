import { type ImportReason } from '@open-lms/contracts';
import {
  type ImportedChange,
  type ImportedWork,
  type OwnValueChange,
  type OwnValueRow,
  type PersonHere,
} from '@open-lms/db';
import { isAdmin, readCells, type Cells, type Known } from './cells.js';
import { type ImportLine } from './lines.js';
import { type OwnFault } from './own-cells.js';
import { newWork } from './work-cells.js';

/** Why a cell cannot be used, and in which field when the reason does not say. */
type Fault = Omit<OwnFault, 'reasonField'> & Partial<OwnFault>;

/** Only what differs from what they have. A role read here is one they do not hold. */
function changeOf(
  before: PersonHere,
  { displayName, role, unitId }: Cells,
  { ownFields, work }: { ownFields: readonly OwnValueChange[]; work?: ImportedWork },
): ImportedChange | undefined {
  const change: Omit<ImportedChange, 'before'> = {
    ...(displayName !== null && { displayName }),
    ...(role && { role }),
    ...(unitId && !before.unitIds.includes(unitId) && { unitId }),
    ...(ownFields.length > 0 && { ownFields }),
    ...(work && { work }),
  };
  return Object.keys(change).length > 0 ? { before, ...change } : undefined;
}

/** The values that are not what they have, each with what they have. */
const newValues = (id: string, values: readonly OwnValueRow[], { ownValues }: Known) =>
  values
    .map((given): OwnValueChange => ({ ...given, was: ownValues.get(id)?.get(given.id) ?? null }))
    .filter(({ value, was }) => value !== was);

/** Why a file does not make this change, though a person may still be able to by hand. */
function refusal(change: ImportedChange, known: Known): ImportReason | undefined {
  const { before, role, displayName, unitId } = change;
  if (!known.mayChange(before.roles)) {
    return 'above_you';
  }
  if (displayName !== undefined && before.fromDirectory) {
    return 'from_directory';
  }
  return (unitId && moveRefusal(before)) || (role && isAdmin(role) ? 'admin_role' : undefined);
}

// Someone is moved out of the one team they were given by hand, and out of no other.
function moveRefusal({ unitIds, syncedUnitIds }: PersonHere): ImportReason | undefined {
  if (unitIds.length > 1) {
    return 'several_teams';
  }
  return syncedUnitIds.length > 0 ? 'from_directory' : undefined;
}

/**
 * What a line changes about someone who is here: something, nothing, or why it may not. Never
 * their email, which says who it is about, nor whether they are deactivated. An empty cell asks
 * for nothing, and neither does "Learner": a role is never taken away.
 */
export function judgeHere(
  line: ImportLine,
  before: PersonHere,
  known: Known,
): ImportedChange | ImportReason | Fault | undefined {
  // Also when nothing would change: whoever sent the file takes them to be back.
  if (before.status === 'deactivated') {
    return 'deactivated';
  }
  const cells = readCells(line, known, before);
  if (typeof cells === 'string') {
    return cells;
  }
  const own = known.ownCells(line);
  if ('reason' in own) {
    return own;
  }
  const given = known.workCells(line);
  if ('reason' in given) {
    return given;
  }
  const change = changeOf(before, cells, {
    ownFields: newValues(before.id, own.values, known),
    work: newWork(given.work, before),
  });
  return change && (refusal(change, known) ?? change);
}
