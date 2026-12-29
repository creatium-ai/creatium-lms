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

export type Found = { kind: 'saved' } | { kind: 'not_saved' } | { kind: 'unknown'; why: Refused };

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
  found.kind === 'saved' || (found.kind === 'unknown' && FINAL.has(found.why.code));

export interface Asked {
  bytes: Blob;
  update: boolean;
}

async function look(file: Asked, signal: AbortSignal, expected: number): Promise<Found> {
  const end = await sendCheck(file.bytes, signal, file.update);
  if (!end.ok) {
    return { kind: 'unknown', why: end };
  }
  const { counts, peopleLimit, overLimit } = end.answer;
  // A full company can have no new rows even when only part of the file was saved.
  if (overLimit && counts.existing < expected) {
    return {
      kind: 'unknown',
      why: { ...refusal('company_people_limit'), limit: peopleLimit, refused: overLimit },
    };
  }
  return { kind: counts.new + counts.changed === 0 ? 'saved' : 'not_saved' };
}

/**
 * After a lost answer, check whether the file's expected people are now here, as it has them.
 * A limit can move people from new to refused while the file is being imported.
 */
export async function findOut(file: Asked, signal: AbortSignal, expected: number): Promise<Found> {
  const until = Date.now() + UNTIL_MS;
  await pause(FIRST_MS, signal);
  let found = await look(file, signal, expected);
  while (!signal.aborted && !isOver(found) && Date.now() < until) {
    await pause(EVERY_MS, signal);
    found = await look(file, signal, expected);
  }
  return found;
}
