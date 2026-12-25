import { z } from 'zod';

// Kept in this tab only. A provider that refuses the address to come back to shows its own error
// and sends nobody back, so this is how the page knows that a sign-in was never finished.
const KEY = 'connecting';
const LONGEST_MS = 15 * 60_000;
const Away = z.object({ id: z.string(), name: z.string(), at: z.number() });
export type Away = z.infer<typeof Away>;

/** Storage can be turned off. The page then works as before, and says nothing. */
function attempt<T>(use: (storage: Storage) => T): T | null {
  try {
    return use(window.sessionStorage);
  } catch {
    return null;
  }
}

/** Remembers that the person is on their way to a provider. */
export const leaveFor = ({ id, name }: Pick<Away, 'id' | 'name'>, at = Date.now()): void =>
  void attempt((storage) => storage.setItem(KEY, JSON.stringify({ id, name, at })));

/** The provider they left for and did not finish at, once: it is forgotten when it is read. */
export function backFrom(now = Date.now()): Away | null {
  const away = attempt((storage) => {
    const raw = storage.getItem(KEY);
    storage.removeItem(KEY);
    return Away.parse(JSON.parse(raw ?? 'null'));
  });
  return away !== null && now - away.at < LONGEST_MS ? away : null;
}
