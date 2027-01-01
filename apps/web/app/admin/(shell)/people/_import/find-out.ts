import type { ImportCheckResponse } from '@open-lms/contracts';
import { refusal, sendCheck, type Refused } from './send';

const FIRST_MS = 5_000;
const EVERY_MS = 10_000;
const UNTIL_MS = 3 * 60_000;
// Asking again cannot change these.
const FINAL = new Set([
  'unauthenticated',
  'forbidden',
  'company_closed',
  'company_changed',
  'company_people_limit',
]);

export type Found =
  | { kind: 'saved'; rechecked: ImportCheckResponse }
  | { kind: 'not_saved' }
  | { kind: 'different_rows' }
  | { kind: 'unknown'; why: Refused };

export const pause = (ms: number, signal: AbortSignal): Promise<void> =>
  new Promise((resolve) => {
    const timer = setTimeout(resolve, ms);
    const stop = (): void => {
      clearTimeout(timer);
      resolve();
    };
    signal.addEventListener('abort', stop, { once: true });
  });

const isOver = (found: Found): boolean =>
  found.kind === 'saved' ||
  found.kind === 'different_rows' ||
  (found.kind === 'unknown' && FINAL.has(found.why.code));

export interface Asked {
  bytes: Blob;
  update: boolean;
}

// Both checks use the same file, and the API includes every refused line, even on large files.
const refusedLines = ({ rows }: ImportCheckResponse) =>
  rows.filter((row) => row.outcome === 'refused').map((row) => row.line);

interface Expected {
  people: number;
  refused: Set<number>;
}

function samePeople(expected: Expected, check: ImportCheckResponse): boolean {
  const { counts } = check;
  return (
    counts.new + counts.changed + counts.existing === expected.people &&
    counts.refused === expected.refused.size &&
    refusedLines(check).every((line) => expected.refused.has(line))
  );
}

async function look(file: Asked, signal: AbortSignal, expected: Expected): Promise<Found> {
  const end = await sendCheck(file.bytes, signal, file.update);
  if (!end.ok) {
    return { kind: 'unknown', why: end };
  }
  const { counts, peopleLimit, overLimit } = end.answer;
  // A full company can have no new rows even when only part of the file was saved.
  if (overLimit && counts.existing < expected.people) {
    return {
      kind: 'unknown',
      why: { ...refusal('company_people_limit'), limit: peopleLimit, refused: overLimit },
    };
  }
  if (!samePeople(expected, end.answer)) {
    return { kind: 'different_rows' };
  }
  return counts.new + counts.changed === 0
    ? { kind: 'saved', rechecked: end.answer }
    : { kind: 'not_saved' };
}

/**
 * After a lost answer, check whether the file's expected people are now here, as it has them.
 * A limit can move people from new to refused while the file is being imported.
 */
export async function findOut(
  file: Asked,
  signal: AbortSignal,
  check: ImportCheckResponse,
): Promise<Found> {
  const { new: added, changed, existing } = check.counts;
  const expected = { people: added + changed + existing, refused: new Set(refusedLines(check)) };
  const until = Date.now() + UNTIL_MS;
  await pause(FIRST_MS, signal);
  let found = await look(file, signal, expected);
  while (!signal.aborted && !isOver(found) && Date.now() < until) {
    await pause(EVERY_MS, signal);
    found = await look(file, signal, expected);
  }
  return found;
}
