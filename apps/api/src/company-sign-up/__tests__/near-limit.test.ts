import { openTestDb, seedOrganisation, type OpenTestDb } from '@open-lms/db/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type LogEntry } from '../../http/request-context.js';
import { logCompanyMark, warnNearCompanyLimit } from '../near-limit.js';

const NEAR = 'companies near the limit';
const FULL = 'company limit reached, no new company can be made';
const setting = 'COMPANY_SIGN_UP_MAX_COMPANIES';

/** Every line of an install that grows from empty to its limit, one company at a time. */
function growing(limit: number) {
  const lines: LogEntry[] = [];
  for (let companies = 1; companies <= limit; companies += 1) {
    logCompanyMark((entry) => lines.push(entry), companies, limit);
  }
  return lines.map(({ msg, companies }) => [msg, companies]);
}

describe('when a company is made', () => {
  it.each([
    [
      200,
      [
        [NEAR, 160],
        [NEAR, 180],
        [FULL, 200],
      ],
    ],
    [
      10,
      [
        [NEAR, 8],
        [NEAR, 9],
        [FULL, 10],
      ],
    ],
    [
      5,
      [
        [NEAR, 4],
        [FULL, 5],
      ],
    ],
    [1, [[FULL, 1]]],
  ])('a limit of %i is told at each of its marks, once', (limit, told) => {
    expect(growing(limit)).toEqual(told);
  });

  it('has the numbers and the name of the setting, and nothing else', () => {
    const lines: LogEntry[] = [];
    logCompanyMark((entry) => lines.push(entry), 8, 10);
    expect(lines).toEqual([{ level: 'warn', msg: NEAR, companies: 8, limit: 10, setting }]);
  });

  it('says nothing without a limit', () => {
    const lines: LogEntry[] = [];
    logCompanyMark((entry) => lines.push(entry), undefined, undefined);
    expect(lines).toEqual([]);
  });
});

describe('at start', () => {
  let t: OpenTestDb;
  beforeAll(async () => {
    t = await openTestDb();
    for (let made = 0; made < 9; made += 1) {
      await seedOrganisation(t.db);
    }
  });
  afterAll(() => t.close());

  async function said(limit?: number, db = () => t.db) {
    const lines: LogEntry[] = [];
    await warnNearCompanyLimit(db, (entry) => lines.push(entry), limit);
    return lines;
  }

  it.each([
    ['between two marks', 11, NEAR],
    ['at the limit', 9, FULL],
    ['above a limit that was lowered', 3, FULL],
  ])('tells once: %s', async (_when, limit, msg) => {
    expect(await said(limit)).toEqual([{ level: 'warn', msg, companies: 9, limit, setting }]);
  });

  it.each([
    ['there is no limit', undefined],
    ['there is room', 12],
  ])('says nothing where %s', async (_when, limit) => {
    expect(await said(limit)).toEqual([]);
  });

  it('gives one line and goes on when the count fails', async () => {
    const down = () => {
      throw new Error('no database');
    };
    expect(await said(3, down)).toMatchObject([
      { level: 'warn', msg: 'could not count the companies' },
    ]);
  });
});
