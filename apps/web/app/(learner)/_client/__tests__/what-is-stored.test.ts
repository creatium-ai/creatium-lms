import { expect, it, vi } from 'vitest';
import { mayBeSaved } from '../may-be-saved';
import { whatIsStored } from '../what-is-stored';

const failure = (code: string, status = 500) => ({ code, status, requestId: null });
const LOST = failure('offline', 0);
const isOn = (now: string): boolean => now === 'on';
const reads = (data: string) => vi.fn(async () => ({ ok: true as const, data }));
const cannotRead = () =>
  vi.fn(async () => ({ ok: false as const, failure: failure('offline', 0) }));

it('takes a change that is stored for made, whatever became of its answer', async () => {
  expect(await whatIsStored(LOST, reads('on'), isOn)).toEqual({ isMade: true, now: 'on' });
});

it('knows that a change is not stored, which is then no doubt any more', async () => {
  const end = await whatIsStored(LOST, reads('off'), isOn);
  expect(end).toMatchObject({ isMade: false, isUnsure: false });
  expect(!end.isMade && mayBeSaved(end.failure)).toBe(false);
});

it('says that nobody knows when it cannot be read either', async () => {
  expect(await whatIsStored(LOST, cannotRead(), isOn)).toEqual({
    isMade: false,
    isUnsure: true,
    failure: LOST,
  });
});

it('does not ask after a refusal with a reason: nothing was changed', async () => {
  const read = reads('on');
  const refused = failure('conflict', 409);
  expect(await whatIsStored(refused, read, isOn)).toEqual({
    isMade: false,
    isUnsure: false,
    failure: refused,
  });
  expect(read).not.toHaveBeenCalled();
});
