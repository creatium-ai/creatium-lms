import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { openTestDb, type OpenTestDb } from '../../__tests__/test-db.js';
import { runCli, type LargeCompanyDeps } from '../cli.js';
import { type Read } from '../measure/read.js';
import { TINY } from './companies.js';

const quick: Read = { name: 'quick one', budgetMs: 60_000, run: () => Promise.resolve() };
const slow: Read = { ...quick, name: 'slow one', budgetMs: -1 };
const ALLOWED = { ALLOW_SAMPLE_DATA: 'true', DATABASE_URL: 'postgres://db.example.test/lms' };

describe('the large company commands', () => {
  let t: OpenTestDb;
  let said: string[];
  let files: Map<string, string>;
  let connected: number;

  beforeAll(async () => {
    t = await openTestDb();
  });
  afterAll(() => t.close());
  beforeEach(() => {
    said = [];
    files = new Map();
    connected = 0;
  });

  const run = (args: string[], overrides: Partial<LargeCompanyDeps> = {}) =>
    runCli(args, {
      env: ALLOWED,
      out: (line) => said.push(line),
      readFile: () => undefined,
      writeFile: (path, text) => files.set(path, text),
      now: () => new Date('2026-06-01T15:45:00Z'),
      connect: () => {
        connected += 1;
        return { db: t.db, close: () => Promise.resolve() };
      },
      companies: [TINY],
      reads: [quick, slow],
      ...overrides,
    });

  it.each([
    [[]],
    [['load']],
    [['fill', 'measure']],
    [['fill', '--runs=3']],
    [['measure', '--runs=0']],
    [['measure', '--runs=1e3']],
    [['measure', '--fast']],
  ])('explains itself for %j, and connects to nothing', async (args) => {
    expect(await run(args)).toBe(2);
    expect(said.join()).toContain('Usage:');
    expect(connected).toBe(0);
  });

  it('fills nothing without the setting', async () => {
    expect(await run(['fill'], { env: { DATABASE_URL: ALLOWED.DATABASE_URL } })).toBe(1);
    expect(connected).toBe(0);
  });

  it('says that there is nothing to measure before the fill, and refuses a second fill', async () => {
    expect(await run(['measure'])).toBe(1);
    expect(said.join()).toContain('run fill first');
    expect(await run(['fill'])).toBe(0);
    expect(await run(['fill'])).toBe(1);
    expect(said.at(-1)).toContain('already holds a company');
  });

  it('measures, fails for a read over its budget and writes the figures to a file', async () => {
    expect(await run(['measure', '--runs=2', '--only=quick'])).toBe(0);
    expect(await run(['measure', '--runs=2', '--json=figures.json'])).toBe(1);
    const { reads } = JSON.parse(files.get('figures.json') ?? '') as { reads: { name: string }[] };
    expect(reads.map(({ name }) => name)).toEqual(['quick one', 'slow one']);
    expect(await run(['measure', '--only=nothing'])).toBe(1);
  });
});
