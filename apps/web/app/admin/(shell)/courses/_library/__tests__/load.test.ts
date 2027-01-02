// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { aLibraryItem, LIBRARY_ITEM_ID, UPLOAD_COURSE_ID } from '../../../../../../test/library';
import { fetchLibrary } from '../../../../../_api/library';
import { kindAndUse } from '../copy';
import { libraryHasPackageItems, loadLibrary, toLibraryCard } from '../load';

vi.mock('../../../../../_api/library', () => ({ fetchLibrary: vi.fn() }));

const FIRST = { q: null, type: null, after: null, all: false, archived: false };
const page = {
  ok: true as const,
  data: { items: [aLibraryItem()], nextCursor: 'next-1', total: 16 },
};

beforeEach(() => void vi.mocked(fetchLibrary).mockReset());

describe('loading library package presence from Own', () => {
  it('reads company-wide presence without listing uploaded courses', async () => {
    vi.mocked(fetchLibrary).mockResolvedValue({
      ok: true,
      data: { items: [], nextCursor: null, total: 0, hasPackageItems: true },
    });
    expect(await libraryHasPackageItems()).toBe(true);
    expect(fetchLibrary).toHaveBeenCalledExactlyOnceWith('kind=page&limit=1');
  });

  it('keeps the old controls when the API omits presence', async () => {
    vi.mocked(fetchLibrary).mockResolvedValue(page);
    expect(await libraryHasPackageItems()).toBe(false);
  });
});

describe('loading the library', () => {
  it.each(['scorm', 'cmi5'] as const)('keeps the %s upload time even after edits', (kind) => {
    const item = aLibraryItem({ content: { kind }, updatedAt: '2027-01-05T16:00:00.000Z' });
    expect(toLibraryCard(item)).toMatchObject({
      title: item.title,
      packageInfo: '#33333301 · 2 Dec 2026, 10:00 UTC',
    });
    expect(toLibraryCard(aLibraryItem())).not.toHaveProperty('packageInfo');
  });

  it('keeps package presence when a filtered archive page has no package rows', async () => {
    vi.mocked(fetchLibrary).mockResolvedValue({
      ok: true,
      data: { items: [], nextCursor: null, total: 0, hasPackageItems: true },
    });
    const state = { ...FIRST, type: 'scorm' as const, archived: true, q: 'safety' };
    expect(await loadLibrary(state)).toMatchObject({ state, rows: [], hasPackageItems: true });
    expect(fetchLibrary).toHaveBeenCalledExactlyOnceWith(
      'search=safety&kind=scorm&archived=true&limit=6',
    );
  });

  it('clears only an older API’s refused package type and its cursor', async () => {
    vi.mocked(fetchLibrary)
      .mockResolvedValueOnce({ ok: false, kind: 'invalid', paths: ['query.kind'] })
      .mockResolvedValueOnce(page);
    const state = {
      ...FIRST,
      type: 'cmi5' as const,
      archived: true,
      q: 'safety',
      after: 'old',
      all: true,
    };
    expect(await loadLibrary(state)).toMatchObject({
      kind: 'rows',
      state: { ...FIRST, archived: true, q: 'safety' },
      refusedType: true,
    });
    expect(fetchLibrary).toHaveBeenLastCalledWith('search=safety&archived=true&limit=6');
  });

  it('clears a saved package type when the library no longer has packages', async () => {
    vi.mocked(fetchLibrary)
      .mockResolvedValueOnce({
        ok: true,
        data: { items: [], nextCursor: null, total: 0, hasPackageItems: false },
      })
      .mockResolvedValueOnce(page);
    const state = { ...FIRST, type: 'scorm' as const, q: 'safety' };
    expect(await loadLibrary(state)).toMatchObject({
      kind: 'rows',
      state: { ...FIRST, q: 'safety' },
      refusedType: true,
    });
    expect(fetchLibrary).toHaveBeenLastCalledWith('search=safety&limit=6');
  });

  it('hands on only what a card shows, with the total', async () => {
    vi.mocked(fetchLibrary).mockResolvedValue(page);
    expect(await loadLibrary(FIRST)).toEqual({
      kind: 'rows',
      state: FIRST,
      rows: [
        {
          id: LIBRARY_ITEM_ID,
          title: 'Our pricing page',
          description: null,
          kind: 'link',
          content: aLibraryItem().content,
          thumbnailUrl: null,
          usedInCourses: 0,
          updatedAt: aLibraryItem().updatedAt,
        },
      ],
      next: 'next-1',
      recovered: false,
      total: 16,
    });
  });

  it.each([
    ['of a newer type', { kind: 'other' } as const],
    ['that is SCORM', { kind: 'scorm' } as const],
    ['that is cmi5', { kind: 'cmi5' } as const],
    ['that is an outside tool', { kind: 'lti', toolId: 'tool-1', url: 'https://t.test/' } as const],
  ])('leaves out what an item %s opens, which cannot be changed here', async (_, content) => {
    const item = aLibraryItem({ content });
    vi.mocked(fetchLibrary).mockResolvedValue({ ok: true, data: { ...page.data, items: [item] } });
    const view = await loadLibrary(FIRST);
    expect(view.kind === 'rows' && view.rows[0]).not.toHaveProperty('content');
  });

  it('calls an outside tool that', () => {
    expect(kindAndUse({ kind: 'lti' }, 2)).toBe('Outside tool, in 2 courses');
  });

  it('looks for archived items only when the whole library is empty', async () => {
    const empty = { ok: true as const, data: { items: [], nextCursor: null, total: 0 } };
    vi.mocked(fetchLibrary).mockResolvedValueOnce(empty).mockResolvedValueOnce(page);
    expect(await loadLibrary(FIRST)).toMatchObject({ rows: [], hasArchived: true });
    expect(vi.mocked(fetchLibrary).mock.calls).toEqual([['limit=6'], ['archived=true&limit=1']]);
    vi.mocked(fetchLibrary).mockClear().mockResolvedValueOnce(empty);
    expect(await loadLibrary({ ...FIRST, q: 'price' })).not.toHaveProperty('hasArchived');
    expect(fetchLibrary).toHaveBeenCalledTimes(1);
  });

  it('keeps which course an uploaded video is, and its picture', async () => {
    const upload = aLibraryItem({
      courseId: UPLOAD_COURSE_ID,
      coverPhoto: 'team-table',
      coverVersion: null,
    });
    vi.mocked(fetchLibrary).mockResolvedValue({
      ok: true,
      data: { ...page.data, items: [upload] },
    });
    expect(await loadLibrary(FIRST)).toMatchObject({
      rows: [{ courseId: UPLOAD_COURSE_ID, coverPhoto: 'team-table', coverVersion: null }],
    });
  });

  it('starts again from the first page when only the page link went stale', async () => {
    vi.mocked(fetchLibrary)
      .mockResolvedValueOnce({ ok: false, kind: 'invalid', paths: ['query.cursor'] })
      .mockResolvedValueOnce(page);
    const view = await loadLibrary({ ...FIRST, after: 'old', all: true });
    expect(view).toMatchObject({ kind: 'rows', recovered: true, total: 16 });
    expect(vi.mocked(fetchLibrary).mock.calls).toEqual([['cursor=old&limit=24'], ['limit=24']]);
  });

  it('says why when there is no answer', async () => {
    vi.mocked(fetchLibrary).mockResolvedValue({ ok: false, kind: 'forbidden' });
    expect(await loadLibrary(FIRST)).toMatchObject({
      kind: 'problem',
      problem: { kind: 'forbidden' },
    });
  });
});
