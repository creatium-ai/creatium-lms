import { describe, expect, it } from 'vitest';
import { databaseLimits } from '../database-limits.js';

describe('the limits on the database', () => {
  it('waits five seconds for one of ten connections, and lets a statement run, unless told', () => {
    const usual = { poolSize: 10, connectionWaitMs: 5000, statementLimitMs: undefined };
    const empty = {
      DB_POOL_SIZE: '',
      DB_CONNECTION_WAIT_SECONDS: '',
      DB_STATEMENT_LIMIT_SECONDS: '',
    };
    expect(databaseLimits({})).toEqual(usual);
    expect(databaseLimits(empty)).toEqual(usual);
  });

  it('reads each of them', () => {
    const env = {
      DB_POOL_SIZE: '25',
      DB_CONNECTION_WAIT_SECONDS: '3',
      DB_STATEMENT_LIMIT_SECONDS: '60',
    };
    expect(databaseLimits(env)).toEqual({
      poolSize: 25,
      connectionWaitMs: 3000,
      statementLimitMs: 60_000,
    });
  });

  it.each([
    ['DB_POOL_SIZE', '1001', 'DB_POOL_SIZE must be a whole number from 1 to 1000, or left empty'],
    [
      'DB_CONNECTION_WAIT_SECONDS',
      '301',
      'DB_CONNECTION_WAIT_SECONDS must be a whole number from 1 to 300, or left empty',
    ],
    [
      'DB_STATEMENT_LIMIT_SECONDS',
      '3601',
      'DB_STATEMENT_LIMIT_SECONDS must be a whole number from 1 to 3600, or left empty',
    ],
  ])('refuses what %s cannot be, and never repeats it', (name, tooMuch, message) => {
    for (const value of [tooMuch, '0', '-1', '1.5', '1e1', '5s', ' ', 'postgres://a:b@c/d']) {
      expect(() => databaseLimits({ [name]: value })).toThrow(new Error(message));
    }
  });
});
