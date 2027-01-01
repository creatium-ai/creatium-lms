// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as api from '../../../../../_api/course-groups';
import {
  findPeople,
  previewSplit,
  readGroups,
  removeGroup,
  saveGroup,
  saveSet,
  sendSplit,
} from '../change';

vi.mock('../../../../../_api/course-groups');

const COURSE = '11111111-1111-4111-8111-111111111101';
const [ONE, TWO] = ['22222222-2222-4222-8222-222222222201', '22222222-2222-4222-8222-222222222202'];
const conflict = (...paths: string[]) => ({ ok: false, kind: 'conflict', paths }) as const;
const made = { ok: true, data: { id: ONE } } as const;

beforeEach(() => vi.resetAllMocks());

describe('what is sent', () => {
  it('makes a group with its people, or changes the one named', async () => {
    vi.mocked(api.addCourseGroup).mockResolvedValue(made);
    vi.mocked(api.changeCourseGroup).mockResolvedValue(made);
    const change = { name: ' Morning  class ', add: [ONE, ONE], remove: [] };
    expect(await saveGroup(COURSE, null, change)).toEqual({ kind: 'ok', data: null });
    expect(api.addCourseGroup).toHaveBeenCalledWith(COURSE, {
      name: 'Morning class',
      personIds: [ONE],
    });
    await saveGroup(COURSE, TWO, { add: [ONE], remove: [] });
    expect(api.changeCourseGroup).toHaveBeenCalledWith(COURSE, TWO, { add: [ONE], remove: [] });
  });

  it('asks for a page of people, and says an email only under a name', async () => {
    const person = { id: ONE, displayName: 'Ada', email: 'ada@example.test', inGroup: true };
    vi.mocked(api.fetchCoursePeople).mockResolvedValue({
      ok: true,
      data: { items: [person, { ...person, id: TWO, displayName: null }], nextCursor: 'n1' },
    });
    expect(await findPeople(COURSE, { q: 'a', groupId: TWO })).toEqual({
      kind: 'ok',
      data: {
        people: [
          { id: ONE, name: 'Ada', email: 'ada@example.test', inGroup: true },
          { id: TWO, name: 'ada@example.test', inGroup: true },
        ],
        next: 'n1',
      },
    });
    expect(api.fetchCoursePeople).toHaveBeenCalledWith(COURSE, `q=a&groupId=${TWO}&limit=50`);
  });

  it('is refused before it is sent when it is no such thing', async () => {
    const wrong = { kind: 'refused', why: 'failed' };
    expect(await readGroups('x')).toEqual(wrong);
    expect(await previewSplit(COURSE, 1)).toEqual(wrong);
    expect(await sendSplit(COURSE, [{ name: 'One', personIds: [] }])).toEqual(wrong);
    expect(await saveSet(COURSE, null, { name: 'Classes', groupIds: [ONE] })).toEqual(wrong);
    expect(api.saveSplit).not.toHaveBeenCalled();
  });
});

it.each([
  [conflict('name_taken'), 'name_taken'],
  [conflict('people_gone'), 'people_gone'],
  [conflict('people'), 'changed'],
  [conflict(), 'failed'],
  [{ ok: false, kind: 'not_found' }, 'gone'],
  [{ ok: false, kind: 'forbidden' }, 'forbidden'],
  [{ ok: false, kind: 'signed_out' }, 'signed_out'],
  [{ ok: false, kind: 'unavailable', reason: 'network' }, 'unreachable'],
] as const)('tells why it was not done: %j', async (answer, why) => {
  vi.mocked(api.deleteCourseGroup).mockResolvedValue(answer as never);
  expect(await removeGroup(COURSE, { id: ONE, people: 2 })).toEqual({ kind: 'refused', why });
});
