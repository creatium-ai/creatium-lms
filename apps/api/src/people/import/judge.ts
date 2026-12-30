import { type ImportOutcome, type ImportReason } from '@open-lms/contracts';
import {
  type ImportedChange,
  type ImportedPerson,
  type OwnValueRow,
  type PersonHere,
} from '@open-lms/db';
import { readCells, type Known } from './cells.js';
import { judgeHere } from './judge-here.js';
import { type ImportLine } from './lines.js';

export interface Judged {
  line: ImportLine;
  outcome: ImportOutcome;
  reason?: ImportReason;
  /** The own field that the reason is about. */
  reasonField?: string;
  /** Whom to add, for `new` only. */
  person?: ImportedPerson;
  /** What to change, for `changed` only. */
  change?: ImportedChange;
  /** What the line gives in own fields, also what they have already, and who that is if here. */
  own?: { personId?: string; values: readonly OwnValueRow[] };
}

const refused = (line: ImportLine, reason?: ImportReason, reasonField?: string): Judged => ({
  line,
  outcome: 'refused',
  reason,
  reasonField,
});

/** Refuses a line for what only the whole file, or everybody who is here, can tell. */
export function refuseLine(one: Judged, reason: ImportReason, reasonField?: string): void {
  Object.assign(one, refused(one.line, reason, reasonField));
  delete one.person;
  delete one.change;
}

function judgeKnown(line: ImportLine, here: PersonHere, known: Known): Judged {
  const found = judgeHere(line, here, known);
  if (typeof found === 'string') {
    return refused(line, found);
  }
  if (found && 'reason' in found) {
    return refused(line, found.reason, found.reasonField);
  }
  const given = known.ownCells(line);
  const own = { personId: here.id, values: 'values' in given ? given.values : [] };
  return found
    ? { line, outcome: 'changed', change: found, own }
    : { line, outcome: 'existing', own };
}

/** What becomes of each line. Without `updateExisting`, no more is read of someone who is here. */
export function judgeAll(
  lines: readonly ImportLine[],
  known: Known,
  updateExisting: boolean,
): Judged[] {
  // Someone can be named twice without the same email twice: once by their name in a sync.
  const seen = new Set<string>();
  return lines.map((line) => {
    const id = updateExisting && line.email && known.here.get(line.email)?.id;
    if (id && seen.has(id)) {
      return refused(line, 'duplicate');
    }
    if (id) {
      seen.add(id);
    }
    return judge(line, known, updateExisting);
  });
}

function judge(line: ImportLine, known: Known, updateExisting: boolean): Judged {
  const { email, problem } = line;
  if (email === undefined) {
    return refused(line, problem);
  }
  const here = known.here.get(email);
  if (here) {
    return updateExisting ? judgeKnown(line, here, known) : { line, outcome: 'existing' };
  }
  const cells = readCells(line, known);
  if (typeof cells === 'string') {
    return refused(line, cells);
  }
  const own = known.ownCells(line);
  return 'reason' in own
    ? refused(line, own.reason, own.reasonField)
    : { line, outcome: 'new', person: { email, ...cells, ownFields: own.values }, own };
}
