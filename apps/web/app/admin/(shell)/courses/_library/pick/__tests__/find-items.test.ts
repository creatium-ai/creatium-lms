// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { aLibraryItem, LIBRARY_ITEM_ID } from '../../../../../../../test/library';
import { fetchLibrary } from '../../../../../../_api/library';
import { findItems } from '../find-items';

vi.mock('../../../../../../_api/library', () => ({ fetchLibrary: vi.fn() }));

beforeEach(() => void vi.mocked(fetchLibrary).mockReset());

describe('finding items for a course', () => {
  it('asks for one page and hands on what a course needs of each', async () => {
    const page = {
      kind: 'link',
      url: 'https://example.org/',
      completionRule: 'on_confirm',
    } as const;
    vi.mocked(fetchLibrary).mockResolvedValue({
      ok: true,
      data: {
        items: [
          aLibraryItem({ content: page, thumbnailUrl: 'https://school.example.org/poster.webp' }),
          aLibraryItem({ content: { kind: 'other' } }),
          aLibraryItem({ content: { kind: 'scorm' } }),
          aLibraryItem({ content: { kind: 'cmi5' } }),
        ],
        nextCursor: 'n1',
        total: 40,
      },
    });
    expect(await findItems({ search: 'price', kind: 'link', cursor: 'n0' })).toEqual({
      kind: 'found',
      items: [
        {
          id: LIBRARY_ITEM_ID,
          title: 'Our pricing page',
          description: null,
          content: page,
          thumbnailUrl: 'https://school.example.org/poster.webp',
        },
      ],
      next: 'n1',
    });
    expect(fetchLibrary).toHaveBeenCalledWith(
      'search=price&kind=link&cursor=n0&forCourse=true&limit=20',
    );
  });

  it('refuses a question that is not one, and says why there is no answer', async () => {
    expect(await findItems({ search: 'x'.repeat(101) })).toMatchObject({ kind: 'failed' });
    expect(await findItems({ kind: 'song' })).toMatchObject({ kind: 'failed' });
    expect(fetchLibrary).not.toHaveBeenCalled();
    vi.mocked(fetchLibrary).mockResolvedValue({ ok: false, kind: 'forbidden' });
    expect(await findItems({})).toEqual({ kind: 'forbidden' });
  });
});
