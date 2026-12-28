import { sql } from 'drizzle-orm';
import { vi } from 'vitest';
import { type World } from '../world.js';

/** From here on it is this moment, for the API and, as it runs in this process, the database. */
export const itIs = (moment: string): void => {
  // One clock that is moved: what the app took of the first would stand still at a second one.
  if (!vi.isFakeTimers()) {
    vi.useFakeTimers({ toFake: ['Date'] });
  }
  vi.setSystemTime(new Date(moment));
};

export const againNow = (): void => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
};

/** Where the server and its database may stand. The day a place says must not follow them. */
export const SERVERS = ['UTC', 'Pacific/Kiritimati', 'Pacific/Honolulu'] as const;

export async function serverStandsIn(w: World, zone: string): Promise<void> {
  vi.stubEnv('TZ', zone);
  await w.db.execute(sql`select set_config('timezone', ${zone}, false)`);
}
