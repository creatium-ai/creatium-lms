// @vitest-environment node
import { beforeEach, expect, it, vi } from 'vitest';
import { aGroup } from '../../../../../../test/groups';
import { aChild, aUnit } from '../../../../../../test/org-units';
import { loadGroup } from '../../../../../_api/groups';
import { fetchUnit } from '../../../../../_api/org-units';
import { loadAmong } from '../among';

vi.mock('../../../../../_api/groups', () => ({ loadGroup: vi.fn() }));
vi.mock('../../../../../_api/org-units', () => ({ fetchUnit: vi.fn() }));

const sales = aUnit({ name: 'Sales', childCount: 1 });
const north = aChild(sales, { name: 'North', childCount: 2 });
const night = aChild(north, { name: 'Night shift' });

beforeEach(() => vi.clearAllMocks());

it.each([
  [sales, { name: 'Sales', place: 'a division', below: true }],
  [north, { name: 'North', place: 'a team in Sales', below: true }],
  [night, { name: 'Night shift', place: 'a team in Sales / North', below: false }],
])('says where a team is and whether others are below it: $name', async (data, words) => {
  vi.mocked(fetchUnit).mockResolvedValue({ ok: true, data });
  const chosen = { kind: 'team', id: data.id } as const;
  expect(await loadAmong(chosen)).toEqual({ ...chosen, ...words });
  expect(loadGroup).not.toHaveBeenCalled();
});

it('names a group', async () => {
  vi.mocked(loadGroup).mockResolvedValue({ ok: true, data: aGroup({ name: 'March class' }) });
  const chosen = { kind: 'group', id: aGroup().id } as const;
  expect(await loadAmong(chosen)).toEqual({
    ...chosen,
    name: 'March class',
    place: 'a group',
    below: false,
  });
});

it('gives the choice without a name while that cannot be read', async () => {
  vi.mocked(fetchUnit).mockResolvedValue({ ok: false, kind: 'unavailable', reason: 'network' });
  const chosen = { kind: 'team', id: sales.id } as const;
  expect(await loadAmong(chosen)).toEqual(chosen);
});
