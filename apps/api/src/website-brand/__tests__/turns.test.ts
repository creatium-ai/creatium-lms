import { expect, it } from 'vitest';
import { TooBusy, turns } from '../turns.js';

it('goes on after work that failed', async () => {
  const inTurn = turns(1, 1);
  const failed = inTurn(() => Promise.reject(new Error('no')));
  const next = inTurn(() => Promise.resolve('done'));
  const refused = inTurn(() => Promise.resolve('never'));
  await expect(failed).rejects.toThrow('no');
  await expect(next).resolves.toBe('done');
  await expect(refused).rejects.toBeInstanceOf(TooBusy);
  await expect(inTurn(() => Promise.resolve('again'))).resolves.toBe('again');
});
