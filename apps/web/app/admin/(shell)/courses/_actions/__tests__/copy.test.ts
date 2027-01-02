// @vitest-environment node
import { revalidatePath } from 'next/cache';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { aCourse, COURSE_ID } from '../../../../../../test/courses';
import { copyCourse, updateCourse } from '../../../../../_api/courses';
import { changeCatalogSetting, readCatalogSetting } from '../../_catalog/actions';
import { makeAgain, makeCopy } from '../copy';

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('../../_catalog/actions', () => ({
  changeCatalogSetting: vi.fn(),
  readCatalogSetting: vi.fn(),
}));
vi.mock('../../../../../_api/courses', () => ({ copyCourse: vi.fn(), updateCourse: vi.fn() }));

const COPY_ID = '22222222-2222-4222-8222-222222222299';
const PHOTO = 'desk-forest';
const answer = (changes = {}) =>
  vi
    .mocked(copyCourse)
    .mockResolvedValue({ ok: true, data: aCourse({ id: COPY_ID, published: false, ...changes }) });

beforeEach(() => {
  vi.clearAllMocks();
  answer();
});

describe('copying a course', () => {
  it('puts the copy on both lists of courses', async () => {
    expect(await makeCopy(COURSE_ID, undefined)).toEqual({ kind: 'copied', id: COPY_ID });
    expect(copyCourse).toHaveBeenCalledWith(COURSE_ID, {});
    expect(updateCourse).not.toHaveBeenCalled();
    expect(vi.mocked(revalidatePath).mock.calls).toEqual([
      ['/admin/courses'],
      ['/admin/courses/library/own'],
    ]);
  });

  it('keeps the photo that a course without a picture shows', async () => {
    await makeCopy(COURSE_ID, PHOTO);
    expect(updateCourse).toHaveBeenCalledWith(COPY_ID, { coverPhoto: PHOTO });
  });

  it.each([
    ['a chosen photo', { coverPhoto: 'team-table' }],
    ['an uploaded picture', { coverVersion: COURSE_ID }],
    ['an address', { thumbnailUrl: 'https://images.example.org/a.webp' }],
  ])('leaves a copy that has %s as it is', async (_what, changes) => {
    answer(changes);
    expect(await makeCopy(COURSE_ID, PHOTO)).toMatchObject({ kind: 'copied' });
    expect(updateCourse).not.toHaveBeenCalled();
  });

  it('passes on what the API says of a full storage', async () => {
    const companyLimit = { kind: 'company_limit', message: 'No room is left.' } as const;
    vi.mocked(copyCourse).mockResolvedValue({ ok: false, kind: 'conflict', companyLimit });
    expect(await makeCopy(COURSE_ID, PHOTO)).toEqual({ kind: 'no_room', why: 'No room is left.' });
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it('sends the key of the press on to the API', async () => {
    await makeCopy(COURSE_ID, undefined, COPY_ID);
    expect(copyCourse).toHaveBeenCalledWith(COURSE_ID, { key: COPY_ID });
  });

  it('tells a copy that was deleted since from any other refusal', async () => {
    const gone = { ok: false as const, kind: 'conflict' as const, paths: ['body.key'] };
    vi.mocked(copyCourse).mockResolvedValue(gone);
    expect(await makeCopy(COURSE_ID, undefined, COPY_ID)).toEqual({ kind: 'copy_deleted' });
  });

  it('asks nothing of the API with a key that is not one', async () => {
    expect(await makeCopy(COURSE_ID, undefined, 'once')).toMatchObject({ kind: 'failed' });
    expect(copyCourse).not.toHaveBeenCalled();
  });

  it('says why when the course is gone', async () => {
    vi.mocked(copyCourse).mockResolvedValue({ ok: false, kind: 'not_found' });
    expect(await makeCopy(COURSE_ID, PHOTO)).toEqual({ kind: 'gone' });
  });

  it('does not call a yes that cannot be read a failure: the copy may be there', async () => {
    vi.mocked(copyCourse).mockResolvedValue({ ok: false, kind: 'unreadable', requestId: 'req-3' });
    expect(await makeCopy(COURSE_ID, undefined, COPY_ID)).toEqual({
      kind: 'unreachable',
      requestId: 'req-3',
    });
  });

  it.each([
    ['../people', undefined],
    [COURSE_ID, 'no-such-photo'],
  ])('asks nothing of the API for %s with %s', async (id, photo) => {
    expect(await makeCopy(id, photo)).toMatchObject({ kind: 'failed' });
    expect(copyCourse).not.toHaveBeenCalled();
  });
});

describe('starting again with new people', () => {
  const copied = { kind: 'copied', id: COPY_ID };
  beforeEach(() => {
    vi.mocked(readCatalogSetting).mockResolvedValue({ enabled: true });
  });

  it('only makes the copy, unless asked to end the joining', async () => {
    expect(await makeAgain(COURSE_ID, undefined, COPY_ID, false)).toEqual(copied);
    expect(copyCourse).toHaveBeenCalledWith(COURSE_ID, { key: COPY_ID, forNewPeople: true });
    expect(changeCatalogSetting).not.toHaveBeenCalled();
  });

  it('ends the joining of the first course, not of the copy', async () => {
    vi.mocked(changeCatalogSetting).mockResolvedValue({ enabled: false });
    expect(await makeAgain(COURSE_ID, undefined, COPY_ID, true)).toEqual(copied);
    const ended = { enabled: false, was: true };
    expect(changeCatalogSetting).toHaveBeenCalledExactlyOnceWith(COURSE_ID, ended);
  });

  it('ends the joining with a code too', async () => {
    const rule = { until: null, listed: false };
    const code = { ...rule, text: 'ABCD2345' };
    vi.mocked(readCatalogSetting).mockResolvedValue({ enabled: false, code });
    vi.mocked(changeCatalogSetting).mockResolvedValue({ enabled: false });
    expect(await makeAgain(COURSE_ID, undefined, COPY_ID, true)).toEqual(copied);
    const ended = { enabled: false, was: false, codeWas: rule };
    expect(changeCatalogSetting).toHaveBeenCalledExactlyOnceWith(COURSE_ID, ended);
  });

  it('says that people can still join when that could not be ended', async () => {
    vi.mocked(changeCatalogSetting).mockResolvedValueOnce(null);
    const half = { ...copied, stillOffered: true };
    vi.mocked(readCatalogSetting).mockResolvedValueOnce(null);
    expect(await makeAgain(COURSE_ID, undefined, COPY_ID, true)).toEqual(half);
    expect(await makeAgain(COURSE_ID, undefined, COPY_ID, true)).toEqual(half);
    vi.mocked(changeCatalogSetting).mockRejectedValueOnce(new Error('lost'));
    expect(await makeAgain(COURSE_ID, undefined, COPY_ID, true)).toEqual(half);
  });

  it('leaves the first course open when there is no copy to go on with', async () => {
    vi.mocked(copyCourse).mockResolvedValue({ ok: false, kind: 'not_found' });
    expect(await makeAgain(COURSE_ID, undefined, COPY_ID, true)).toEqual({ kind: 'gone' });
    expect(changeCatalogSetting).not.toHaveBeenCalled();
  });
});
