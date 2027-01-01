// @vitest-environment node
import { beforeEach, expect, it, vi } from 'vitest';
import { TOOL_ID } from '../../../../../../../test/outside-tools';
import { setPaused } from '../pause';

const api = vi.hoisted(() => ({ pauseAddon: vi.fn(), revalidatePath: vi.fn() }));
vi.mock('../../../../../../_api/lti-addons', () => api);
vi.mock('next/cache', () => ({ revalidatePath: api.revalidatePath }));
vi.spyOn(console, 'info').mockImplementation(() => undefined);
beforeEach(() => {
  api.pauseAddon.mockReset();
  api.revalidatePath.mockReset();
});

it('pauses an add-on and reads the page again', async () => {
  api.pauseAddon.mockResolvedValue({ ok: true, data: null });
  expect(await setPaused(TOOL_ID, true)).toEqual({ kind: 'paused' });
  expect(api.pauseAddon).toHaveBeenCalledWith(TOOL_ID, { paused: true });
  expect(api.revalidatePath).toHaveBeenCalled();
  await setPaused(TOOL_ID, false, true);
  expect(api.pauseAddon).toHaveBeenLastCalledWith(TOOL_ID, { paused: false, dropWaiting: true });
});

it('says why it was not done, and sends nothing that is no such call', async () => {
  const failed = { kind: 'refused', reason: 'failed', requestId: null };
  expect(await setPaused('../me', true)).toEqual(failed);
  expect(await setPaused(TOOL_ID, 'yes')).toEqual(failed);
  expect(await setPaused(TOOL_ID, false, 'yes')).toEqual(failed);
  expect(api.pauseAddon).not.toHaveBeenCalled();
  api.pauseAddon.mockResolvedValue({ ok: false, kind: 'not_found' });
  expect(await setPaused(TOOL_ID, true)).toMatchObject({ reason: 'gone' });
});
