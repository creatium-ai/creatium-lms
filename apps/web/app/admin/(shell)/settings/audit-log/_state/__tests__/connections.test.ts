import type { AuditParty } from '@open-lms/contracts';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { anAuditEvent } from '../../../../../../../test/audit';
import { fetchScimTokens } from '../../../../../../_api/scim-tokens';
import { connectionTimesOf } from '../connections';

vi.mock('../../../../../../_api/scim-tokens', () => ({ fetchScimTokens: vi.fn() }));

const connection = (changes: Partial<AuditParty> = {}): AuditParty => ({
  type: 'scim_token',
  id: 't1',
  name: null,
  status: 'active',
  ...changes,
});
const token = (id: string, createdAt: string) => ({
  id,
  label: null,
  createdAt,
  lastUsedAt: null,
  revokedAt: null,
});
const items = [token('t2', '2026-11-03T08:05:00.000Z'), token('t1', '2026-10-14T14:20:00.000Z')];

beforeEach(() => {
  vi.mocked(fetchScimTokens).mockReset().mockResolvedValue({ ok: true, data: { items } });
});

describe('when the directory connections with no name were made', () => {
  it('asks once, whether a connection made a change or was changed', async () => {
    const records = [
      anAuditEvent({ actor: connection() }),
      anAuditEvent({ subject: connection({ id: 't2' }) }),
    ];
    expect(await connectionTimesOf(records)).toEqual({
      t1: '2026-10-14T14:20:00.000Z',
      t2: '2026-11-03T08:05:00.000Z',
    });
    expect(fetchScimTokens).toHaveBeenCalledTimes(1);
  });

  it('does not ask when every connection has a name', async () => {
    const named = anAuditEvent({ actor: connection({ name: 'Head office' }) });
    expect(await connectionTimesOf([named, anAuditEvent({ actor: null })])).toEqual({});
    expect(fetchScimTokens).not.toHaveBeenCalled();
  });

  it('leaves them out for someone who may not see the connections', async () => {
    vi.mocked(fetchScimTokens).mockResolvedValue({ ok: false, kind: 'forbidden' });
    expect(await connectionTimesOf([anAuditEvent({ subject: connection() })])).toEqual({});
  });
});
