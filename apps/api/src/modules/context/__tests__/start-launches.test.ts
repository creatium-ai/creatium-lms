import { describe, expect, it } from 'vitest';
import { startLaunches } from '../start-launches.js';

const COACH = 'https://coach.example.test';

describe('what launches need at the start', () => {
  it('is nothing on an install that sets nothing', async () => {
    const lines: string[] = [];
    const launches = await startLaunches({}, (line) => lines.push(line));
    expect(launches).toMatchObject({ launchKey: undefined, launchSigningBroken: false });
    expect(launches.resultSenders?.size).toBe(0);
    expect(lines).toEqual([]);
  });

  it('names both settings when the key cannot be used, and goes on', async () => {
    const lines: string[] = [];
    const env = { CONTEXT_LAUNCH_SIGNING_KEY: 'not a key', LAUNCH_RESULT_SENDERS: COACH };
    const launches = await startLaunches(env, (line) => lines.push(line));
    expect(launches).toMatchObject({ launchKey: undefined, launchSigningBroken: true });
    expect(lines).toEqual([
      expect.stringContaining('are not signed until then'),
      expect.stringContaining('No coach, roleplay or assessment score is taken'),
    ]);
  });
});
