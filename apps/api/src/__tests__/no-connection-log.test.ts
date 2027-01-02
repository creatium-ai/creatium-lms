import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { noConnectionLog } from '../no-connection-log.js';

const TIMED_OUT = new Error('timeout exceeded when trying to connect');
const BUSY = { open: 10, idle: 0, waiting: 31 };
const line = {
  level: 'warn',
  msg: 'no database connection for a request or job',
  reason: 'timeout exceeded when trying to connect',
  ...BUSY,
};

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

it('warns once a minute however many go without, and counts the others', () => {
  const log = vi.fn();
  const tell = noConnectionLog(log);

  for (let time = 0; time < 500; time += 1) {
    tell(TIMED_OUT, BUSY);
  }
  expect(log.mock.calls).toEqual([[{ ...line, notLogged: 0 }]]);

  vi.advanceTimersByTime(60_000);
  tell(TIMED_OUT, BUSY);
  expect(log).toHaveBeenCalledTimes(2);
  expect(log).toHaveBeenLastCalledWith({ ...line, notLogged: 499 });
});

it('names a refusal of Postgres by its code, as its words can hold a name', () => {
  const log = vi.fn();
  const refused = Object.assign(new Error('role "ada" is not permitted to log in'), {
    severity: 'FATAL',
    code: '53300',
  });
  noConnectionLog(log)(refused, { open: 0, idle: 0, waiting: 0 });
  expect(log).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ reason: '53300' }));
});
