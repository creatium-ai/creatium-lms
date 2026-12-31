// @vitest-environment node
import { OWN_FIELD_MADE_OTHERWISE } from '@open-lms/contracts';
import { revalidatePath } from 'next/cache';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NUMBER, OFFICE } from '../../../../../../../test/own-fields';
import { createOwnField, orderOwnFields } from '../../../../../../_api/own-fields';
import { addField, orderFields } from '../fields';

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('../../../../../../_api/own-fields', () => ({
  createOwnField: vi.fn(),
  orderOwnFields: vi.fn(),
}));

const KEY = 'aaaaaaaa-0000-4000-8000-000000000001';
const BODY = { name: ' Employee number ', kind: 'text', isUnique: true, key: KEY };
const ORDER = { seenOrder: '0123456789abcdef', ids: [OFFICE.id, NUMBER.id] };
const LIST = { items: [OFFICE, NUMBER], order: 'fedcba9876543210' };

beforeEach(() => {
  vi.resetAllMocks();
  vi.spyOn(console, 'info').mockImplementation(() => undefined);
});

describe('adding a field', () => {
  it('sends it as the API stores it, and has the page read again', async () => {
    vi.mocked(createOwnField).mockResolvedValue({ ok: true, data: NUMBER });
    expect(await addField(BODY)).toEqual({ kind: 'added', name: 'Employee number' });
    expect(createOwnField).toHaveBeenCalledWith({
      ...{ about: 'person', name: 'Employee number', kind: 'text' },
      ...{ isUnique: true, managersSee: false, key: KEY },
    });
    expect(revalidatePath).toHaveBeenCalledWith('/admin/settings/people-fields');
  });

  it.each([
    ['conflict', 'body.name', 'name_taken'],
    ['invalid', 'body.name', 'name_reserved'],
    ['conflict', 'limit', 'full'],
    ['conflict', 'body.key', 'made_and_gone'],
    ['conflict', OWN_FIELD_MADE_OTHERWISE, 'made_otherwise'],
  ] as const)('says why not: %s at %s', async (kind, path, reason) => {
    vi.mocked(createOwnField).mockResolvedValue({ ok: false, kind, paths: [path] });
    expect(await addField(BODY)).toMatchObject({ kind: 'refused', reason });
  });

  it('does not send what no form can send', async () => {
    expect(await addField({ ...BODY, organisationId: 'x' })).toMatchObject({ reason: 'failed' });
    expect(createOwnField).not.toHaveBeenCalled();
  });

  it('does not claim that nothing was saved without an answer', async () => {
    vi.mocked(createOwnField).mockResolvedValue({
      ok: false,
      kind: 'unavailable',
      reason: 'network',
    });
    expect(await addField(BODY)).toMatchObject({ reason: 'unreachable' });
  });
});

describe('a new order', () => {
  it('goes with the one that was seen, and answers with the list as it is then', async () => {
    vi.mocked(orderOwnFields).mockResolvedValue({ ok: true, data: LIST });
    expect(await orderFields(ORDER)).toEqual({ kind: 'ordered', list: LIST });
    expect(orderOwnFields).toHaveBeenCalledWith({ about: 'person', ...ORDER });
  });

  it('is not saved over a change of somebody else', async () => {
    vi.mocked(orderOwnFields).mockResolvedValue({ ok: false, kind: 'conflict' });
    expect(await orderFields(ORDER)).toMatchObject({ kind: 'refused', reason: 'moved' });
    expect(revalidatePath).toHaveBeenCalled();
  });
});
