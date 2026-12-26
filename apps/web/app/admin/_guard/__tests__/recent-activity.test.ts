// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { personWith } from '../../../../test/me';
import { fetchRecentEvents } from '../../../_api/audit-events';
import { fetchScimTokens } from '../../../_api/scim-tokens';
import { recentActivityFor } from '../recent-activity';

vi.mock('../../../_api/audit-events', () => ({ fetchRecentEvents: vi.fn() }));
vi.mock('../../../_api/scim-tokens', () => ({ fetchScimTokens: vi.fn() }));
const ask = vi.mocked(fetchRecentEvents);

beforeEach(() => vi.resetAllMocks());

describe('recent activity for Home', () => {
  it.each(['manager', 'author'] as const)('never asks for the log for a %s', (role) => {
    expect(recentActivityFor(personWith(role))).toBeNull();
    expect(ask).not.toHaveBeenCalled();
  });

  it('asks for the newest changes for a person who may read the log', async () => {
    ask.mockResolvedValue({ ok: true, data: { items: [], nextCursor: null } });
    expect(await recentActivityFor(personWith('admin'))).toEqual({ kind: 'ok', rows: [] });
    expect(ask).toHaveBeenCalledWith({ limit: 50, cursor: undefined });
    expect(fetchScimTokens).not.toHaveBeenCalled();
  });

  it('shows five changes, and none of the content the organization started with', async () => {
    const record = (action: string, by: string | null, id: number) => ({
      id: `0c1d7e2b-6c0a-4e59-b0a4-1f2a3b4c5d${id}`,
      at: '2026-12-22T09:00:00.000000Z',
      action,
      actor: by && { type: 'person', id: 'p', name: by, status: 'active' },
      subject: { type: 'library_item', id: 'v', name: 'Good questions', status: 'active' },
      details: {},
      requestId: null,
    });
    const starts = ['course.created', 'course.published', 'library_item.created'];
    const items = [
      ...starts.map((action, at) => record(action, null, 10 + at)),
      record('library_item.archived', null, 20),
      ...starts.map((action, at) => record(action, 'Asha Rao', 30 + at)),
      ...starts.map((action, at) => record(action, 'Li Wei', 40 + at)),
    ];
    const starter = Array.from({ length: 50 }, (_, at) => record('course.created', null, at));
    ask.mockResolvedValueOnce({ ok: true, data: { items: starter, nextCursor: 'older' } } as never);
    ask.mockResolvedValueOnce({ ok: true, data: { items, nextCursor: 'unused' } } as never);
    const shown = await recentActivityFor(personWith('admin'));
    expect(ask).toHaveBeenCalledTimes(2);
    expect(ask).toHaveBeenLastCalledWith({ limit: 50, cursor: 'older' });
    const names = shown?.kind === 'ok' ? shown.rows.map(({ who }) => who) : [];
    expect(names).toEqual(['The system', 'Asha Rao', 'Asha Rao', 'Asha Rao', 'Li Wei']);
  });

  it('reads at most ten pages even if there is always an older page', async () => {
    let page = 0;
    ask.mockImplementation(async () => {
      page += 1;
      return { ok: true as const, data: { items: [], nextCursor: String(page) } };
    });
    expect(await recentActivityFor(personWith('admin'))).toEqual({ kind: 'ok', rows: [] });
    expect(ask).toHaveBeenCalledTimes(10);
  });

  it('keeps the changes already found when an older page fails', async () => {
    const event = {
      id: '0c1d7e2b-6c0a-4e59-b0a4-1f2a3b4c5d66',
      at: '2026-12-22T09:00:00.000000Z',
      action: 'library_item.archived',
      actor: null,
      subject: { type: 'library_item', id: 'v', name: 'Good questions', status: 'active' },
      details: {},
      requestId: null,
    } as const;
    ask.mockResolvedValueOnce({ ok: true, data: { items: [event], nextCursor: 'older' } });
    ask.mockResolvedValueOnce({
      ok: false,
      failure: { code: 'internal', status: 500, requestId: 'req-1' },
    });
    expect(await recentActivityFor(personWith('admin'))).toMatchObject({
      kind: 'ok',
      rows: [{ who: 'The system' }],
    });
    expect(ask).toHaveBeenCalledTimes(2);
  });

  it('stops if the log repeats its cursor', async () => {
    ask.mockResolvedValue({ ok: true, data: { items: [], nextCursor: 'same' } });
    expect(await recentActivityFor(personWith('admin'))).toEqual({ kind: 'ok', rows: [] });
    expect(ask).toHaveBeenCalledTimes(2);
  });

  it('looks up when a directory connection with no name was made', async () => {
    const id = '5f0c2a52-8f0e-4d5e-9a57-2f1f8f0c0a11';
    const createdAt = '2026-12-01T09:00:00.000Z';
    const record = {
      id: '0c1d7e2b-6c0a-4e59-b0a4-1f2a3b4c5d66',
      at: '2026-12-22T09:00:00.000000Z',
      action: 'person.created',
      actor: { type: 'scim_token', id, name: null, status: 'active' },
      subject: { type: 'person', id: 'p', name: 'Li Wei', status: 'active' },
      details: {},
      requestId: null,
    } as const;
    ask.mockResolvedValue({ ok: true, data: { items: [record], nextCursor: null } });
    vi.mocked(fetchScimTokens).mockResolvedValue({
      ok: true,
      data: { items: [{ id, createdAt }] },
    } as never);
    expect(await recentActivityFor(personWith('admin'))).toMatchObject({
      rows: [{ who: 'Directory connection made', whoMadeAt: createdAt }],
    });
  });

  it('turns any failure into one state, without the reason', async () => {
    ask.mockResolvedValue({
      ok: false,
      failure: { code: 'internal', status: 500, requestId: 'req-1' },
    });
    expect(await recentActivityFor(personWith('admin'))).toEqual({ kind: 'failed' });
  });
});
