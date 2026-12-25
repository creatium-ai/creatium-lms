// @vitest-environment node
import { revalidatePath } from 'next/cache';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { aCourse, aToolCourse, COURSE_ID } from '../../../../../../test/courses';
import { fetchCourse, updateCourse } from '../../../../../_api/courses';
import { changeTool } from '../tool';

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('../../../../../_api/courses', () => ({ fetchCourse: vi.fn(), updateCourse: vi.fn() }));

const TOOL = '44444444-4444-4444-8444-444444444402';
const chosen = (url = '') => ({ toolId: TOOL, url });

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(fetchCourse).mockResolvedValue({ ok: true, data: aToolCourse() });
  vi.mocked(updateCourse).mockResolvedValue({ ok: true, data: aToolCourse() });
});

describe('changing the tool of a course', () => {
  it('sends the tool alone, so it opens at its own link', async () => {
    expect(await changeTool(COURSE_ID, chosen(' '))).toEqual({ kind: 'saved' });
    expect(updateCourse).toHaveBeenCalledWith(COURSE_ID, {
      content: { kind: 'lti', toolId: TOOL, url: undefined },
    });
    expect(revalidatePath).toHaveBeenCalledWith(`/admin/courses/${COURSE_ID}`);
  });

  it('sends the link of this course with it', async () => {
    const url = 'https://tool.example.org/part-2';
    await changeTool(COURSE_ID, chosen(url));
    expect(updateCourse).toHaveBeenCalledWith(COURSE_ID, {
      content: { kind: 'lti', toolId: TOOL, url },
    });
  });

  it('sends nothing for a link that is not one, or for anything but a tool and a link', async () => {
    expect(await changeTool(COURSE_ID, chosen('javascript:alert(1)'))).toEqual({
      kind: 'wrong_link',
    });
    const long = `https://tool.example.org/${'a'.repeat(2048)}`;
    expect(await changeTool(COURSE_ID, chosen(long))).toEqual({ kind: 'long_link' });
    for (const input of [null, { toolId: 'x', url: '' }, { ...chosen(), extra: 1 }]) {
      expect(await changeTool(COURSE_ID, input)).toMatchObject({ kind: 'failed' });
    }
    expect(updateCourse).not.toHaveBeenCalled();
  });

  it('does not replace other content the course was given since', async () => {
    vi.mocked(fetchCourse).mockResolvedValue({ ok: true, data: aCourse() });
    expect(await changeTool(COURSE_ID, chosen())).toEqual({ kind: 'conflict' });
    expect(updateCourse).not.toHaveBeenCalled();
  });

  it.each([
    ['content.toolId', 'wrong_tool'],
    ['content.url', 'wrong_link'],
  ])('says what the API refused: %s', async (path, kind) => {
    vi.mocked(updateCourse).mockResolvedValue({ ok: false, kind: 'invalid', paths: [path] });
    expect(await changeTool(COURSE_ID, chosen())).toEqual({ kind });
  });

  it('says when the course is gone', async () => {
    vi.mocked(fetchCourse).mockResolvedValue({ ok: false, kind: 'not_found' });
    expect(await changeTool(COURSE_ID, chosen())).toEqual({ kind: 'gone' });
  });
});
