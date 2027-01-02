import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ApiFailure } from '../../../_api/call';
import { pinPost, removePost, writePost, writeReply } from '../../../_api/community';
import { type Change, change, post, reply } from '../actions';

vi.mock('../../../_api/community', () => ({
  closePost: vi.fn(),
  closeReports: vi.fn(),
  deletePost: vi.fn(),
  editPost: vi.fn(),
  pinPost: vi.fn(),
  removePost: vi.fn(),
  reportPost: vi.fn(),
  writePost: vi.fn(),
  writeReply: vi.fn(),
}));
afterEach(() => vi.resetAllMocks());

const ID = '22222222-3333-4444-8555-666666666666';
const body = { id: ID, title: 'Hello', text: 'Words' };
const refused = (failure: Partial<ApiFailure>) => ({
  ok: false as const,
  failure: { code: 'conflict' as const, status: 409, requestId: null, ...failure },
});

describe('writing', () => {
  it.each([
    [refused({ code: 'too_many_requests' }), 'limit'],
    [refused({ code: 'not_found' }), 'gone'],
    [refused({ paths: ['closed'] }), 'closed'],
    [refused({ paths: ['pinned'] }), 'full'],
    [refused({ paths: ['text'] }), 'changed'],
    [refused({}), 'failed'],
    [refused({ code: 'unreachable' }), 'failed'],
    [{ ok: true as const, data: { id: ID } }, 'done'],
  ])('says how it ended: %#', async (result, ending) => {
    vi.mocked(writePost).mockResolvedValue(result);
    expect(await post(body)).toBe(ending);
  });

  it('sends nothing that the API would refuse anyway', async () => {
    expect(await post({ ...body, title: ' ' })).toBe('failed');
    expect(await reply('../people', { id: ID, text: 'Words' })).toBe('failed');
    expect(writePost).not.toHaveBeenCalled();
    expect(writeReply).not.toHaveBeenCalled();
  });
});

describe('one press', () => {
  it('pins and unpins', async () => {
    vi.mocked(pinPost).mockResolvedValue({ ok: true, data: null });
    expect(await change('pin', ID)).toBe('done');
    await change('unpin', ID);
    expect(vi.mocked(pinPost).mock.calls).toEqual([
      [ID, true],
      [ID, false],
    ]);
  });

  it('knows no other names and no other ids', async () => {
    expect(await change('constructor' as Change, ID)).toBe('failed');
    expect(await change('remove', 'x/../y')).toBe('failed');
    expect(removePost).not.toHaveBeenCalled();
  });
});
