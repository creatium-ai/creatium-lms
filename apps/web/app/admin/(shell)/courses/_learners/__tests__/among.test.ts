// @vitest-environment node
import { beforeEach, expect, it, vi } from 'vitest';
import { aGroup } from '../../../../../../test/groups';
import { aChild, aUnit } from '../../../../../../test/org-units';
import { loadCourseGroups } from '../../../../../_api/course-groups';
import { loadGroup } from '../../../../../_api/groups';
import { fetchUnit } from '../../../../../_api/org-units';
import { loadAmong } from '../among';

vi.mock('../../../../../_api/course-groups', () => ({ loadCourseGroups: vi.fn() }));
vi.mock('../../../../../_api/groups', () => ({ loadGroup: vi.fn() }));
vi.mock('../../../../../_api/org-units', () => ({ fetchUnit: vi.fn() }));

const COURSE = '11111111-1111-4111-8111-111111111101';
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
  expect(await loadAmong(COURSE, chosen)).toEqual({ ...chosen, ...words });
  expect(loadGroup).not.toHaveBeenCalled();
});

it('names a group', async () => {
  vi.mocked(loadGroup).mockResolvedValue({ ok: true, data: aGroup({ name: 'March class' }) });
  const chosen = { kind: 'group', id: aGroup().id } as const;
  expect(await loadAmong(COURSE, chosen)).toEqual({
    ...chosen,
    name: 'March class',
    place: 'a group',
    below: false,
  });
});

it('gives the choice without a name while that cannot be read', async () => {
  vi.mocked(fetchUnit).mockResolvedValue({ ok: false, kind: 'unavailable', reason: 'network' });
  const chosen = { kind: 'team', id: sales.id } as const;
  expect(await loadAmong(COURSE, chosen)).toEqual(chosen);
});

it('names a group and a set of the course itself', async () => {
  const [morning, day] = [aGroup().id, aUnit().id];
  const groups = [{ id: morning, name: 'Morning class', people: 2 }];
  const sets = [{ id: day, name: 'Day classes', people: 2, groupIds: [morning] }];
  vi.mocked(loadCourseGroups).mockResolvedValue({ ok: true, data: { groups, sets } });
  expect(await loadAmong(COURSE, { kind: 'coursegroup', id: morning })).toMatchObject({
    name: 'Morning class',
    place: 'a group in this course',
  });
  expect(await loadAmong(COURSE, { kind: 'groupset', id: day })).toMatchObject({
    name: 'Day classes',
    place: 'a set of groups in this course',
  });
  const gone = { kind: 'groupset', id: morning } as const;
  expect(await loadAmong(COURSE, gone)).toEqual(gone);
});
