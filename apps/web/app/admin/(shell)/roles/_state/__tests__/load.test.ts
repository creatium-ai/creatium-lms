// @vitest-environment node
import type { OrgUnit } from '@open-lms/contracts';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { aListedPerson } from '../../../../../../test/people';
import { fetchUnit, fetchUnits } from '../../../../../_api/org-units';
import { fetchUnitRoleHolders } from '../../../../../_api/unit-roles';
import { fetchPeople } from '../../../../../_api/people';
import type { RolesState } from '../address';
import { loadRoles } from '../load';

vi.mock('../../../../../_api/people', () => ({ fetchPeople: vi.fn() }));
vi.mock('../../../../../_api/org-units', () => ({
  fetchUnit: vi.fn(),
  fetchUnits: vi.fn(async () => ({ ok: false, kind: 'not_found' })),
}));
vi.mock('../../../../../_api/unit-roles', () => ({ fetchUnitRoleHolders: vi.fn() }));

const people = vi.mocked(fetchPeople);
const unit = vi.mocked(fetchUnit);
const holders = vi.mocked(fetchUnitRoleHolders);
const UNIT_ID = '0b8f6a0e-6a55-4d0e-9d55-0d0f5f8f6a03';
const SALES: OrgUnit = {
  id: UNIT_ID,
  parentId: null,
  kind: 'team',
  name: 'Sales',
  source: 'manual',
  path: [],
  childCount: 0,
  memberCount: 2,
  createdAt: '2026-12-01T09:00:00.000Z',
  updatedAt: '2026-12-01T09:00:00.000Z',
};
const page = (count: number, nextCursor: string | null = null) => ({
  ok: true as const,
  data: { items: Array.from({ length: count }, () => aListedPerson()), nextCursor },
});
const state = (change: Partial<RolesState> = {}): RolesState => ({
  role: 'admin',
  after: null,
  unit: null,
  ...change,
});
const holder = (role: string) => ({
  id: aListedPerson().id,
  displayName: 'Farid Haddad',
  email: 'farid.haddad@example.org',
  status: 'active' as const,
  roles: [{ role, source: 'manual', givenAt: '2026-12-01T09:00:00.000Z' }],
});

beforeEach(() => {
  people.mockReset();
  unit.mockReset();
  holders.mockReset();
  vi.mocked(fetchUnits).mockClear();
});

describe('loading the roles page', () => {
  it('counts each role and lists the chosen one', async () => {
    people.mockImplementation(async (query) =>
      query.includes('limit=100') ? page(query.includes('author') ? 2 : 0) : page(1, 'next'),
    );
    const view = await loadRoles(state());
    expect(view.counts.map(({ role, count }) => [role, count])).toEqual([
      ['manager', 0],
      ['author', 2],
      ['admin', 0],
      ['auditor', 0],
    ]);
    expect(view.holders).toMatchObject({ kind: 'people', next: 'next', recovered: false });
    expect(view.unit).toBeNull();
  });

  it('counts and lists someone who manages one team only', async () => {
    const colm = aListedPerson({
      unitRoles: [{ role: 'manager', items: [{ id: UNIT_ID, name: 'Docks' }], total: 1 }],
    });
    people.mockImplementation(async (query) =>
      query.includes('role=any_manager')
        ? { ok: true, data: { items: [colm], nextCursor: null } }
        : page(0),
    );
    const view = await loadRoles(state({ role: 'manager' }));
    expect(view.counts.find(({ role }) => role === 'manager')?.count).toBe(1);
    expect(view.holders).toMatchObject({ kind: 'people', people: [colm] });
  });

  it('counts as learners the people with no role, as the people list does', async () => {
    people.mockImplementation(async (query) => page(query.includes('role=none') ? 3 : 1));
    expect((await loadRoles(state())).learners).toMatchObject({ count: 3, more: false });
    expect(people).toHaveBeenCalledWith('role=none&limit=100');
  });

  it('says a count is more than one page when the API has more', async () => {
    people.mockResolvedValue(page(100, 'more'));
    const [first] = (await loadRoles(state())).counts;
    expect(first).toEqual({ role: 'manager', count: 100, more: true });
  });

  it('leaves a count unknown when it could not be read', async () => {
    people.mockImplementation(async (query) =>
      query.includes('limit=100') ? { ok: false, kind: 'error', requestId: null } : page(0),
    );
    const view = await loadRoles(state());
    expect(view.counts.every((count) => count.count === null)).toBe(true);
    expect(view.holders.kind).toBe('people');
  });

  it('goes back to the first page when only the page link went stale', async () => {
    people.mockImplementation(async (query) =>
      query.includes('cursor=old')
        ? { ok: false, kind: 'invalid', paths: ['query.cursor'] }
        : page(1),
    );
    const view = await loadRoles(state({ after: 'old' }));
    expect(view.holders).toMatchObject({ kind: 'people', recovered: true });
    expect(view.state.after).toBeNull();
  });

  it('names the problem when the holders cannot be read', async () => {
    people.mockResolvedValue({ ok: false, kind: 'unavailable', reason: 'network' });
    const view = await loadRoles(state());
    expect(view.holders).toEqual({
      kind: 'problem',
      problem: { kind: 'unavailable', reason: 'network' },
    });
  });

  it('reads a chosen unit and keeps only its managers', async () => {
    people.mockResolvedValue(page(0));
    unit.mockResolvedValue({ ok: true, data: SALES });
    holders.mockResolvedValue({
      ok: true,
      data: { items: [holder('manager'), holder('admin')], nextCursor: null },
    });
    const view = await loadRoles(state({ role: 'manager', unit: UNIT_ID }));
    expect(view.unit).toMatchObject({ kind: 'unit', unit: SALES, more: false });
    expect(view.unit?.kind === 'unit' && view.unit.managers).toHaveLength(1);
  });

  it('reads no unit where the managers are not shown', async () => {
    people.mockResolvedValue(page(0));
    expect(await loadRoles(state({ unit: UNIT_ID }))).toMatchObject({ unit: null, noUnits: false });
    expect(unit).not.toHaveBeenCalled();
    expect(fetchUnits).not.toHaveBeenCalled();
  });

  it('says a unit is missing when the API does not know it', async () => {
    people.mockResolvedValue(page(0));
    unit.mockResolvedValue({ ok: false, kind: 'not_found' });
    holders.mockResolvedValue({ ok: false, kind: 'not_found' });
    expect((await loadRoles(state({ role: 'manager', unit: UNIT_ID }))).unit).toEqual({
      kind: 'missing',
    });
  });

  it('names the problem when the unit managers cannot be read', async () => {
    people.mockResolvedValue(page(0));
    unit.mockResolvedValue({ ok: true, data: SALES });
    holders.mockResolvedValue({ ok: false, kind: 'error', requestId: 'req-1' });
    expect((await loadRoles(state({ role: 'manager', unit: UNIT_ID }))).unit).toEqual({
      kind: 'problem',
      problem: { kind: 'error', requestId: 'req-1' },
    });
  });
});
