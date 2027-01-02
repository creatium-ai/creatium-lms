import { act, cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { saveMyTimeZone } from '../../_client/time-zone';
import { KeepTimeZone } from '../KeepTimeZone';

vi.mock('../../_client/time-zone', () => ({ saveMyTimeZone: vi.fn() }));

const said = vi.mocked(saveMyTimeZone);
const options = Intl.DateTimeFormat().resolvedOptions();
const beIn = (timeZone: string) =>
  vi
    .spyOn(Intl.DateTimeFormat.prototype, 'resolvedOptions')
    .mockReturnValue({ ...options, timeZone });
const comeBack = (state: DocumentVisibilityState = 'visible') =>
  act(async () => {
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue(state);
    document.dispatchEvent(new Event('visibilitychange'));
  });
const refused = (status: number) =>
  ({ ok: false, failure: { code: 'any', status, requestId: null } }) as const;

beforeEach(() => {
  said.mockReset().mockResolvedValue({ ok: true, data: { timeZone: 'Asia/Kolkata' } });
  beIn('Asia/Kolkata');
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});
const open = () =>
  act(async () => {
    render(<KeepTimeZone />);
  });

it('says the zone once, and again only from another one', async () => {
  await open();
  await comeBack();
  expect(said.mock.calls).toEqual([['Asia/Kolkata']]);
  beIn('America/New_York');
  await comeBack('hidden');
  expect(said).toHaveBeenCalledTimes(1);
  await comeBack();
  expect(said.mock.calls.slice(1)).toEqual([['America/New_York']]);
});

it.each([
  ['an answer that was lost is asked for again', 0, 2],
  ['a zone the server does not know is not', 400, 1],
])('%s', async (_what, status, times) => {
  said.mockResolvedValue(refused(status));
  await open();
  await comeBack();
  expect(said).toHaveBeenCalledTimes(times);
});

it('stops when the page is left', async () => {
  await open();
  cleanup();
  beIn('America/New_York');
  await comeBack();
  expect(said).toHaveBeenCalledTimes(1);
});
