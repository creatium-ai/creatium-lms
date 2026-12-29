import { type ImportReason } from '@open-lms/contracts';
import { type ImportedChange, type PersonHere } from '@open-lms/db';
import { isAdmin, readCells, type Cells, type Known } from './cells.js';
import { type ImportLine } from './lines.js';

// A name typed by hand and one from a sync can write the same letter in two ways.
const sameName = (one: string, other: string | null): boolean =>
  one.normalize('NFC') === other?.normalize('NFC');

/** Only what differs from what they have. A role read here is one they do not hold. */
function changeOf(
  before: PersonHere,
  { displayName, role, unitId }: Cells,
): ImportedChange | undefined {
  const change: Omit<ImportedChange, 'before'> = {
    ...(displayName !== null && !sameName(displayName, before.displayName) && { displayName }),
    ...(role && { role }),
    ...(unitId && !before.unitIds.includes(unitId) && { unitId }),
  };
  return Object.keys(change).length > 0 ? { before, ...change } : undefined;
}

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
): ImportedChange | ImportReason | undefined {
  // Also when nothing would change: whoever sent the file takes them to be back.
  if (before.status === 'deactivated') {
    return 'deactivated';
  }
  const cells = readCells(line, known, before.roles);
  if (typeof cells === 'string') {
    return cells;
  }
  const change = changeOf(before, cells);
  return change && (refusal(change, known) ?? change);
}
