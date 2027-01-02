// @vitest-environment node
import { revalidatePath } from 'next/cache';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { aCourse, aToolCourse, COURSE_ID } from '../../../../../../test/courses';
import { changeCourseTool, fetchCourse } from '../../../../../_api/courses';
import { changeTool } from '../tool';

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('../../../../../_api/courses', () => ({
  changeCourseTool: vi.fn(),
  fetchCourse: vi.fn(),
}));

const TOOL = '44444444-4444-4444-8444-444444444402';
const chosen = (url = '') => ({ toolId: TOOL, url });

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(fetchCourse).mockResolvedValue({ ok: true, data: aToolCourse() });
  vi.mocked(changeCourseTool).mockResolvedValue({ ok: true, data: aToolCourse() });
});

describe('changing the tool of a course', () => {
  it('keeps the draft guard even when preflight finds the course published', async () => {
    vi.mocked(changeCourseTool).mockResolvedValueOnce({
      ok: false,
      kind: 'conflict',
      paths: ['wasPublished'],
    });
    const input = { ...chosen(), wasPublished: false };
    expect(await changeTool(COURSE_ID, input)).toEqual({ kind: 'published_meanwhile' });
    expect(changeCourseTool).toHaveBeenCalledWith(
      COURSE_ID,
      expect.objectContaining({ wasPublished: false }),
    );
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it('passes the original link, not the newer course from the preflight', async () => {
    const was = chosen('https://tool.example.org/original');
    const input = { ...chosen('https://tool.example.org/edited'), was };
    expect(await changeTool(COURSE_ID, input)).toEqual({ kind: 'saved' });
    expect(changeCourseTool).toHaveBeenCalledWith(COURSE_ID, {
      content: { kind: 'lti', toolId: TOOL, url: input.url },
      was: { content: { kind: 'lti', ...was } },
    });
  });

  it('sends the tool alone, so it opens at its own link', async () => {
    expect(await changeTool(COURSE_ID, chosen(' '))).toEqual({ kind: 'saved' });
    expect(changeCourseTool).toHaveBeenCalledWith(COURSE_ID, {
      content: { kind: 'lti', toolId: TOOL, url: undefined },
    });
    expect(revalidatePath).toHaveBeenCalledWith(`/admin/courses/${COURSE_ID}`);
  });

  it('sends the link of this course with it', async () => {
    const url = 'https://tool.example.org/part-2';
    await changeTool(COURSE_ID, chosen(url));
    expect(changeCourseTool).toHaveBeenCalledWith(COURSE_ID, {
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
    expect(changeCourseTool).not.toHaveBeenCalled();
  });

  it('does not replace other content the course was given since', async () => {
    vi.mocked(fetchCourse).mockResolvedValue({ ok: true, data: aCourse() });
    expect(await changeTool(COURSE_ID, chosen())).toEqual({ kind: 'conflict' });
    expect(changeCourseTool).not.toHaveBeenCalled();
  });

  it.each([
    { kind: 'unreadable', requestId: 'req-4' },
    { kind: 'error', requestId: 'req-5' },
    { kind: 'unavailable', reason: 'network' },
  ] as const)('sends nothing when the course check returns $kind', async (failure) => {
    vi.mocked(fetchCourse).mockResolvedValue({ ok: false, ...failure });
    expect(await changeTool(COURSE_ID, chosen())).toEqual({
      kind: 'not_checked',
      requestId: 'requestId' in failure ? failure.requestId : null,
    });
    expect(changeCourseTool).not.toHaveBeenCalled();
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it('says that this server opens no tools', async () => {
    vi.mocked(changeCourseTool).mockResolvedValue({ ok: false, kind: 'tools_off' });
    expect(await changeTool(COURSE_ID, chosen())).toEqual({ kind: 'tools_off', title: null });
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it.each([
    ['content.toolId', 'wrong_tool'],
    ['content.url', 'wrong_link'],
  ])('says what the API refused: %s', async (path, kind) => {
    vi.mocked(changeCourseTool).mockResolvedValue({ ok: false, kind: 'invalid', paths: [path] });
    expect(await changeTool(COURSE_ID, chosen())).toEqual({ kind });
  });

  it('does not call a yes that cannot be read a failure: the course may open it now', async () => {
    vi.mocked(changeCourseTool).mockResolvedValue({
      ...{ ok: false, kind: 'unreadable' },
      requestId: 'req-3',
    });
    expect(await changeTool(COURSE_ID, chosen())).toEqual({
      kind: 'unreachable',
      requestId: 'req-3',
    });
  });

  it('says when the course is gone', async () => {
    vi.mocked(fetchCourse).mockResolvedValue({ ok: false, kind: 'not_found' });
    expect(await changeTool(COURSE_ID, chosen())).toEqual({ kind: 'gone' });
  });
});

it('distinguishes an expired choice from a missing tool', async () => {
  vi.mocked(changeCourseTool).mockResolvedValue({
    ok: false,
    kind: 'invalid',
    paths: ['content.choiceId'],
  });
  expect(await changeTool(COURSE_ID, { ...chosen(), choiceId: crypto.randomUUID() })).toEqual({
    kind: 'choice_expired',
  });
});
