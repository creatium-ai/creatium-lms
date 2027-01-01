// @vitest-environment node
import { beforeEach, expect, it, vi } from 'vitest';
import { blockPerson, deleteMessage, sendMessage } from '../../../../_api/messages';
import { block, remove, send } from '../actions';

vi.mock('../../../../_api/messages', () => ({
  blockPerson: vi.fn(),
  deleteMessage: vi.fn(),
  markConversationRead: vi.fn(),
  reportMessage: vi.fn(),
  sendMessage: vi.fn(),
  setMyMessages: vi.fn(),
}));

const ID = '22222222-3333-4444-8555-666666666666';
const body = { id: ID, personId: ID, text: 'Hi' };
const failed = (code: 'not_found' | 'too_many_requests' | 'unreachable') => ({
  ok: false as const,
  failure: { code, status: 400, requestId: null },
});
beforeEach(() => vi.resetAllMocks());

it.each([
  ['not_found', 'unreachable'],
  ['too_many_requests', 'limit'],
  ['unreachable', 'failed'],
] as const)('says why a message was not sent: %s', async (code, why) => {
  vi.mocked(sendMessage).mockResolvedValue(failed(code));
  expect(await send(body)).toEqual({ ok: false, why });
});

it('calls nothing with an input that no page sends', async () => {
  expect(await send({ ...body, text: ' ' })).toEqual({ ok: false, why: 'failed' });
  expect(await block('../admin', true)).toBe('failed');
  expect(await remove({ id: ID, messageId: 'x' })).toBe('failed');
  for (const call of [sendMessage, blockPerson, deleteMessage]) {
    expect(call).not.toHaveBeenCalled();
  }
});
