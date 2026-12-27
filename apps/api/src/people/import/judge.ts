import { type ImportOutcome, type ImportReason } from '@open-lms/contracts';
import { type ImportedChange, type ImportedPerson, type PersonHere } from '@open-lms/db';
import { readCells, type Known } from './cells.js';
import { judgeHere } from './judge-here.js';
import { type ImportLine } from './lines.js';

export interface Judged {
  line: ImportLine;
  outcome: ImportOutcome;
  reason?: ImportReason;
  /** Whom to add, for `new` only. */
  person?: ImportedPerson;
  /** What to change, for `changed` only. */
  change?: ImportedChange;
}

function judgeKnown(line: ImportLine, here: PersonHere, known: Known): Judged {
  const found = judgeHere(line, here, known);
  if (found === undefined) {
    return { line, outcome: 'existing' };
  }
  return typeof found === 'string'
    ? { line, outcome: 'refused', reason: found }
    : { line, outcome: 'changed', change: found };
}

const DUPLICATE = { outcome: 'refused', reason: 'duplicate' } as const;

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
      return { line, ...DUPLICATE };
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
    return { line, outcome: 'refused', reason: problem };
  }
  const here = known.here.get(email);
  if (here) {
    return updateExisting ? judgeKnown(line, here, known) : { line, outcome: 'existing' };
  }
  const cells = readCells(line, known);
  return typeof cells === 'string'
    ? { line, outcome: 'refused', reason: cells }
    : { line, outcome: 'new', person: { email, ...cells } };
}
