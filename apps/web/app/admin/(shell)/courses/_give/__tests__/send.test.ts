// @vitest-environment node
import { GIVE_COURSES_CHANGED_SINCE } from '@open-lms/contracts';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { giveCounts } from '../../../../../../test/give-courses';
import { checkGiveCourses, giveCourses } from '../../../../../_api/give-courses';
import { countChoice, saveChoice } from '../send';

vi.mock('../../../../../_api/give-courses', () => ({
  checkGiveCourses: vi.fn(),
  giveCourses: vi.fn(),
}));
vi.mock('../../../../../_api/course-modules', () => ({ WAS_PUBLISHED: 'body.wasPublished' }));

const ID = '11111111-1111-4111-8111-111111111111';
const CHOICE = { userIds: [ID], courseIds: [ID] };
const SEEN = { ...CHOICE, seen: 'a'.repeat(64) };
const no = (failure: object) => ({ ok: false, ...failure }) as never;

beforeEach(() => vi.resetAllMocks());

describe('counting', () => {
  it('sends the choice and gives the count back', async () => {
    const counts = { new: 1 };
    vi.mocked(checkGiveCourses).mockResolvedValue({ ok: true, data: counts } as never);
    expect(await countChoice(CHOICE)).toEqual({ kind: 'counted', counts });
    expect(checkGiveCourses).toHaveBeenCalledExactlyOnceWith(CHOICE);
  });

  it('asks nothing for what the API would refuse', async () => {
    expect(await countChoice({ ...CHOICE, userIds: [] })).toMatchObject({ kind: 'failed' });
    expect(await saveChoice(CHOICE)).toMatchObject({ kind: 'failed' });
    expect(checkGiveCourses).not.toHaveBeenCalled();
    expect(giveCourses).not.toHaveBeenCalled();
  });
});

describe('counting one course for more people than one save takes', () => {
  const many = Array.from({ length: 1001 }, () => crypto.randomUUID());
  const choice = { userIds: many, courseIds: [ID] };
  const part = (haveIt: string[]) =>
    ({ ok: true, data: giveCounts({ people: 10, new: 4, existing: 1, haveIt }) }) as never;

  it('asks part by part and adds them up, with nothing to save in one go', async () => {
    vi.mocked(checkGiveCourses)
      .mockResolvedValueOnce(part(['a']))
      .mockResolvedValueOnce(part(['b']))
      .mockResolvedValueOnce(part([]));
    const answer = await countChoice(choice);
    expect(answer).toMatchObject({
      counts: { people: 30, courses: 2, new: 12, existing: 3, haveIt: ['a', 'b'] },
    });
    expect(answer).toHaveProperty('counts.seen', undefined);
    const asked = vi.mocked(checkGiveCourses).mock.calls.map(([body]) => body.userIds);
    expect(asked.map(({ length }) => length)).toEqual([500, 500, 1]);
    expect(asked.flat()).toEqual(many);
  });

  it('stops at the first part that fails', async () => {
    vi.mocked(checkGiveCourses).mockResolvedValue(no({ kind: 'forbidden' }));
    expect(await countChoice(choice)).toEqual({ kind: 'forbidden' });
    expect(checkGiveCourses).toHaveBeenCalledOnce();
  });

  it('is not for several courses', async () => {
    const two = { ...choice, courseIds: [ID, many[0]] };
    expect(await countChoice(two)).toMatchObject({ kind: 'failed' });
    expect(checkGiveCourses).not.toHaveBeenCalled();
  });
});

describe('saving', () => {
  it.each([
    [{ kind: 'conflict', paths: [GIVE_COURSES_CHANGED_SINCE] }, 'changed_since'],
    [{ kind: 'conflict' }, 'conflict'],
    [{ kind: 'invalid', paths: ['body.due.at'] }, 'past'],
    [{ kind: 'forbidden' }, 'forbidden'],
    // These can come after everything was saved.
    [{ kind: 'error', requestId: 'r1' }, 'unreachable'],
    [{ kind: 'unavailable', reason: 'network' }, 'unreachable'],
    [{ kind: 'unreadable', requestId: null }, 'unreachable'],
  ])('reads %o as %s', async (failure, kind) => {
    vi.mocked(giveCourses).mockResolvedValue(no(failure));
    expect((await saveChoice(SEEN)).kind).toBe(kind);
  });
});
