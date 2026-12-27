import type { UpdateLibraryItemBody } from '@open-lms/contracts';
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { aLibraryItem } from '../../../../../../test/library';
import type { LibraryItem } from '../../../../../_api/library';
import { toLibraryCard } from '../load';
import { useLibraryPage } from '../useLibraryPage';

const api = vi.hoisted(() => ({ addLibraryItem: vi.fn(), changeLibraryItem: vi.fn() }));
vi.mock('../../../../../_api/library', () => api);
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
// The real action, without the server around it.
vi.mock('../actions', async () => ({ keepPageAction: (await import('../add-item')).keepPage }));

const ID = '6f1f3f0e-0d5c-4c55-9d0c-0c3f3a0b7a01';
const PAGE = '6f1f3f0e-0d5c-4c55-9d0c-0c3f3a0b7a02';
const NEW_PAGE = '6f1f3f0e-0d5c-4c55-9d0c-0c3f3a0b7a03';
const LOST = { ok: false, kind: 'unavailable', reason: 'network' };
const pageItem = (title: string): LibraryItem =>
  aLibraryItem({ id: ID, title, content: { kind: 'page', pageId: PAGE } });

/** What the library has. */
let stored: LibraryItem;
const change = async (_id: string, body: UpdateLibraryItemBody) => {
  stored = { ...stored, ...body } as LibraryItem;
  return { ok: true, data: stored };
};
const rename = (title: string) => {
  stored = { ...stored, title };
};
const sent = () => api.changeLibraryItem.mock.calls.map(([, body]) => body as unknown);

const show = () => renderHook(() => useLibraryPage(vi.fn(), vi.fn())).result;
type Shown = ReturnType<typeof show>;
const write = (shown: Shown, title: string, pageId = PAGE) =>
  act(async () => shown.current.written({ title, pageId }));
const close = (shown: Shown) => act(async () => void (await shown.current.close()));
function goOn(): Shown {
  const shown = show();
  act(() => shown.current.goOn(toLibraryCard(stored)));
  return shown;
}

beforeEach(() => {
  vi.resetAllMocks();
  stored = pageItem('Our plan');
  api.changeLibraryItem.mockImplementation(change);
});
afterEach(cleanup);

describe('writing on in a page of the library', () => {
  it('leaves the name that someone else gave it meanwhile', async () => {
    const shown = goOn();
    rename('Our plan for spring');
    await write(shown, 'Our plan');
    await close(shown);
    expect(stored.title).toBe('Our plan for spring');
    expect(shown.current.open).toBeNull();
  });

  it('leaves that name too when the words went into a new page', async () => {
    const shown = goOn();
    rename('Our plan for spring');
    await write(shown, 'Our plan', NEW_PAGE);
    expect(stored).toMatchObject({
      title: 'Our plan for spring',
      content: { kind: 'page', pageId: NEW_PAGE },
    });
  });

  it('sends a name that was typed here, once and alone', async () => {
    const shown = goOn();
    await write(shown, 'Our new plan');
    await write(shown, 'Our new plan');
    await close(shown);
    expect(sent()).toEqual([{ title: 'Our new plan' }]);
  });

  it('puts the old name back after a save that may have arrived', async () => {
    const shown = goOn();
    api.changeLibraryItem.mockImplementationOnce(async (id, body) => {
      await change(id, body);
      return LOST;
    });
    await write(shown, 'Our new plan');
    await write(shown, 'Our plan');
    await close(shown);
    expect(stored.title).toBe('Our plan');
  });

  it('stays open while the name could not be kept', async () => {
    const shown = goOn();
    api.changeLibraryItem.mockResolvedValue(LOST);
    await write(shown, 'Our new plan');
    await close(shown);
    expect(shown.current.open).not.toBeNull();
    api.changeLibraryItem.mockImplementation(change);
    await close(shown);
    expect(stored.title).toBe('Our new plan');
    expect(shown.current.open).toBeNull();
  });
});

describe('writing a new page of the library', () => {
  it('adds it once, and changes only its name from then on', async () => {
    api.addLibraryItem.mockResolvedValue({ ok: true, data: pageItem('Our plan') });
    const shown = show();
    act(() => shown.current.write());
    await write(shown, 'Our plan');
    await write(shown, 'Our new plan');
    await close(shown);
    expect(api.addLibraryItem.mock.calls).toEqual([
      [
        {
          key: expect.any(String) as unknown,
          title: 'Our plan',
          description: null,
          content: { kind: 'page', pageId: PAGE },
          thumbnailUrl: null,
        },
      ],
    ]);
    expect(sent()).toEqual([{ title: 'Our new plan' }]);
  });
});

describe('a new page whose first answer was lost', () => {
  const keys = () => api.addLibraryItem.mock.calls.map(([body]) => (body as { key?: string }).key);

  it('is sent again under the key it had, and the next new page under another', async () => {
    api.addLibraryItem.mockResolvedValueOnce(LOST).mockResolvedValue({ ok: true, data: stored });
    const shown = show();
    act(() => shown.current.write());
    await write(shown, 'Our plan', NEW_PAGE);
    await close(shown);
    act(() => shown.current.write());
    await write(shown, 'Another', NEW_PAGE);

    const [first, again, next] = keys();
    expect(first).toMatch(/^[\da-f-]{36}$/);
    expect(again).toBe(first);
    expect(next).not.toBe(first);
  });
});
