// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { aCourse, COURSE_ID } from '../../../../../../test/courses';
import { fetchCourses } from '../../../../../_api/courses';
import { findCourses } from '../find-courses';

vi.mock('../../../../../_api/courses', () => ({ fetchCourses: vi.fn() }));
vi.mock('../../../../../_api/people', () => ({ fetchPeople: vi.fn() }));

const found = (items: unknown[], nextCursor: string | null = null) =>
  ({ ok: true, data: { items, nextCursor } }) as never;

beforeEach(() => vi.clearAllMocks());

describe('finding a course to give', () => {
  it('searches all courses, drafts too, and says where the list goes on', async () => {
    const course = aCourse({ published: false });
    const next = 'more';
    vi.mocked(fetchCourses).mockResolvedValue(found([course], next));
    expect(await findCourses('price', null)).toEqual({
      kind: 'found',
      items: [
        { id: COURSE_ID, title: course.title, published: false, createdAt: course.createdAt },
      ],
      next,
    });
    expect(fetchCourses).toHaveBeenCalledWith('search=price&limit=20');
  });

  it('lists the first ones before anything is typed, and reads on from a place', async () => {
    vi.mocked(fetchCourses).mockResolvedValue(found([]));
    await findCourses('  ', 'more');
    expect(fetchCourses).toHaveBeenCalledWith('cursor=more&limit=20');
  });

  it('can leave out the drafts', async () => {
    vi.mocked(fetchCourses).mockResolvedValue(found([]));
    await findCourses('', null, { published: true });
    expect(fetchCourses).toHaveBeenCalledWith('published=true&limit=20');
  });

  it('says when the list could not be read', async () => {
    vi.mocked(fetchCourses).mockResolvedValue({ ok: false, kind: 'unreachable' } as never);
    expect(await findCourses('a', null)).toEqual({ kind: 'failed' });
  });

  it('asks nothing for a text or a place the API would refuse', async () => {
    expect(await findCourses('x'.repeat(5000), null)).toEqual({
      kind: 'found',
      items: [],
      next: null,
    });
    expect(await findCourses('a', 7)).toEqual({ kind: 'failed' });
    expect(fetchCourses).not.toHaveBeenCalled();
  });
});
