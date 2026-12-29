// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { managerOfATeam, personWith } from '../../../../../../test/me';
import { aUnit } from '../../../../../../test/org-units';
import { fetchUnits } from '../../../../../_api/org-units';
import { fetchUnitProgress } from '../../../../../_api/progress';
import { readUnitPage } from '../unit-page';

vi.mock('../../../../../_api/org-units', () => ({ fetchUnits: vi.fn() }));
vi.mock('../../../../../_api/progress', () => ({ fetchUnitProgress: vi.fn() }));

const UNIT = aUnit();
const PAGE = { items: [UNIT], nextCursor: 'c2' };
const MANAGER = personWith('manager');
const HALF = { enrolments: 2, completed: 1 };

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(fetchUnits).mockResolvedValue({ ok: true, data: PAGE });
  vi.mocked(fetchUnitProgress).mockResolvedValue({
    ok: true,
    data: { items: [{ id: UNIT.id, name: UNIT.name, path: [], ...HALF }], nextCursor: null },
  });
});

describe('a page of teams with how far they are', () => {
  it('reads both for the same teams and joins them', async () => {
    const answer = await readUnitPage({ parentId: UNIT.id, cursor: 'c1' }, MANAGER);

    expect(answer).toEqual({ ok: true, data: { ...PAGE, progress: { [UNIT.id]: HALF } } });
    expect(fetchUnits).toHaveBeenCalledWith({ parentId: UNIT.id, cursor: 'c1' });
    const query = new URLSearchParams(vi.mocked(fetchUnitProgress).mock.calls[0]?.[0]);
    expect(Object.fromEntries(query)).toEqual({ limit: '25', parentId: UNIT.id, cursor: 'c1' });
  });

  it('reads it for a person who sees progress over some teams only', async () => {
    await readUnitPage({}, managerOfATeam());
    expect(fetchUnitProgress).toHaveBeenCalledOnce();
  });

  it('asks nothing for a person who may not see progress', async () => {
    const me = { ...personWith(), permissions: ['people.read' as const] };
    expect(await readUnitPage({}, me)).toEqual({ ok: true, data: PAGE });
    expect(fetchUnitProgress).not.toHaveBeenCalled();
  });

  it('still gives the teams when how far they are cannot be read', async () => {
    vi.mocked(fetchUnitProgress).mockResolvedValue({ ok: false, kind: 'error', requestId: 'r1' });
    expect(await readUnitPage({}, MANAGER)).toEqual({ ok: true, data: PAGE });
  });

  it('does not wait long for how far they are', async () => {
    await readUnitPage({}, MANAGER);
    const [, , timeoutMs] = vi.mocked(fetchUnitProgress).mock.calls[0]!;
    expect(timeoutMs).toBeLessThanOrEqual(2000);
  });

  it('says why when the teams cannot be read', async () => {
    const lost = { ok: false, kind: 'error', requestId: 'r2' } as const;
    vi.mocked(fetchUnits).mockResolvedValue(lost);
    expect(await readUnitPage({}, MANAGER)).toEqual(lost);
  });
});
