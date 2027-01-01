import { beforeEach, expect, it, vi } from 'vitest';
import {
  addMyPriorLearning,
  readMyPriorLearning,
  removeMyPriorLearning,
} from '../../_api/prior-learning';
import { addPriorLearningAction, removePriorLearningAction } from '../actions';
import { loadMyPriorLearning } from '../mine';

vi.mock('../../_api/prior-learning', () => ({
  addMyPriorLearning: vi.fn(),
  readMyPriorLearning: vi.fn(),
  removeMyPriorLearning: vi.fn(),
}));

const ID = '11111111-1111-4111-8111-111111111111';
const INPUT = { title: 'First aid', issuer: 'Harbor School', issuedOn: '2026-03-01' };
const refused = (code: string) =>
  ({ ok: false, failure: { code, status: 409, requestId: null } }) as never;

beforeEach(() => vi.resetAllMocks());

it('shows nothing with an API that does not know of it, and says when it fails', async () => {
  vi.mocked(readMyPriorLearning).mockResolvedValue(refused('not_found'));
  expect(await loadMyPriorLearning()).toBeUndefined();
  vi.mocked(readMyPriorLearning).mockResolvedValue(refused('unreachable'));
  expect(await loadMyPriorLearning()).toBe('failed');
  vi.mocked(readMyPriorLearning).mockResolvedValue({ ok: true, data: { items: [] } });
  expect(await loadMyPriorLearning()).toEqual([]);
});

it('checks what it is given before it asks the API', async () => {
  expect(await addPriorLearningAction({ ...INPUT, state: 'accepted' })).toEqual({ kind: 'failed' });
  expect(await removePriorLearningAction('../people')).toBe('failed');
  expect(addMyPriorLearning).not.toHaveBeenCalled();
  expect(removeMyPriorLearning).not.toHaveBeenCalled();
});

it('gives the id that the API says is the new one', async () => {
  vi.mocked(addMyPriorLearning).mockResolvedValue({ ok: true, data: { items: [], added: ID } });
  expect(await addPriorLearningAction(INPUT)).toEqual({ kind: 'saved', id: ID });
});

it('tells a full list and a reviewed one apart from a failure', async () => {
  vi.mocked(addMyPriorLearning).mockResolvedValue(refused('conflict'));
  expect(await addPriorLearningAction(INPUT)).toEqual({ kind: 'full' });
  vi.mocked(removeMyPriorLearning).mockResolvedValueOnce(refused('conflict'));
  expect(await removePriorLearningAction(ID)).toBe('reviewed');
  vi.mocked(removeMyPriorLearning).mockResolvedValueOnce(refused('not_found'));
  expect(await removePriorLearningAction(ID)).toBe('removed');
  vi.mocked(removeMyPriorLearning).mockResolvedValueOnce(refused('internal'));
  expect(await removePriorLearningAction(ID)).toBe('failed');
});
