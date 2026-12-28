import type { UpdateLibraryItemBody } from '@open-lms/contracts';
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { aLibraryItem } from '../../../../../../test/library';
import type { LibraryItem } from '../../../../../_api/library';
import { toLibraryCard } from '../load';
import { useLibraryPage } from '../useLibraryPage';

const api = vi.hoisted(() => ({
  addLibraryItem: vi.fn(),
  changeLibraryItem: vi.fn(),
  fetchLibraryItem: vi.fn(),
}));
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

const show = () =>
  renderHook(() => useLibraryPage({ onAdded: vi.fn(), onChanged: vi.fn() })).result;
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

describe('a new page that someone else changed after its first answer was lost', () => {
  const theirs = () => pageItem('Theirs now');

  /** The first try arrives without an answer, and the item is renamed before the second. */
  async function retried() {
    api.addLibraryItem.mockResolvedValueOnce(LOST).mockImplementation(async () => {
      stored = theirs();
      return { ok: true, data: stored };
    });
    const added = vi.fn();
    const shown = renderHook(() => useLibraryPage({ onAdded: added, onChanged: vi.fn() })).result;
    act(() => shown.current.write());
    await write(shown, 'Our plan');
    await write(shown, 'Our plan', NEW_PAGE);
    return { shown, added };
  }

  it('stays open, says what it is called now, and overwrites nothing', async () => {
    const { shown, added } = await retried();

    expect(shown.current.open).not.toBeNull();
    expect(shown.current.meanwhile).toMatch(/was changed after you opened this page.*“Theirs now”/);
    expect(shown.current.meanwhile).toMatch(/Its words there are not these.*Done again/);
    await write(shown, 'Our plan for spring', NEW_PAGE);
    expect(sent()).toEqual([]);
    expect(added).not.toHaveBeenCalled();
  });

  it('gives it what was written here once Done is chosen again', async () => {
    const { shown, added } = await retried();
    await close(shown);

    expect(sent()).toEqual([
      {
        title: 'Our plan',
        content: { kind: 'page', pageId: NEW_PAGE },
        seenUpdatedAt: theirs().updatedAt,
      },
    ]);
    expect(stored).toMatchObject({ title: 'Our plan', content: { pageId: NEW_PAGE } });
    expect(shown.current.open).toBeNull();
    expect(added).toHaveBeenCalledWith('Our plan');
  });

  it('checks each version shown before Done can replace it', async () => {
    const { shown } = await retried();
    api.changeLibraryItem.mockImplementation(checked);
    api.fetchLibraryItem.mockImplementation(async () => ({ ok: true, data: stored }));
    stored = { ...pageItem('Newer title'), updatedAt: AFTER };

    await close(shown);

    expect(stored.title).toBe('Newer title');
    expect(shown.current.meanwhile).toMatch(/Newer title/);
    expect(shown.current.open).not.toBeNull();
    await close(shown);
    expect(sent().at(-1)).toMatchObject({ seenUpdatedAt: AFTER });
    expect(shown.current.open).toBeNull();
  });

  it('does not send it by the Done that found the change', async () => {
    api.addLibraryItem.mockResolvedValueOnce(LOST).mockImplementation(async () => {
      stored = theirs();
      return { ok: true, data: stored };
    });
    const shown = show();
    act(() => shown.current.write());
    await write(shown, 'Our plan');
    await close(shown);

    expect(shown.current.open).not.toBeNull();
    expect(sent()).toEqual([]);
  });

  it('asks again if a newer edit restored the words from before the warning', async () => {
    const { shown } = await retried();
    await write(shown, 'My new title', NEW_PAGE);
    api.changeLibraryItem.mockImplementation(checked);
    api.fetchLibraryItem.mockImplementation(async () => ({ ok: true, data: stored }));
    stored = { ...pageItem('Our plan'), updatedAt: AFTER };

    await close(shown);

    expect(stored.title).toBe('Our plan');
    expect(shown.current.meanwhile).toMatch(/Our plan/);
    expect(sent()).toHaveLength(1);
  });
});

describe('a new page renamed here after its first answer was lost', () => {
  /** The first try arrives without an answer, and the writer renames the page before the next. */
  async function renamed() {
    api.addLibraryItem.mockResolvedValueOnce(LOST).mockImplementation(async () => ({
      ok: true,
      data: stored,
    }));
    const shown = show();
    act(() => shown.current.write());
    await write(shown, 'Our plan');
    await write(shown, 'Our plan for spring');
    return shown;
  }

  it('saves the new name as a change of what the first try added', async () => {
    const shown = await renamed();

    expect(shown.current.meanwhile).toBeNull();
    expect(sent()).toEqual([{ title: 'Our plan for spring', seenUpdatedAt: stored.updatedAt }]);
    expect(stored.title).toBe('Our plan for spring');
  });

  it('stays open when the item was changed before that save landed', async () => {
    api.changeLibraryItem.mockImplementation(async () => {
      stored = pageItem('Theirs now');
      return { ok: false, kind: 'conflict' };
    });
    api.fetchLibraryItem.mockImplementation(async () => ({ ok: true, data: stored }));

    const shown = await renamed();

    expect(shown.current.open).not.toBeNull();
    expect(shown.current.meanwhile).toMatch(/was changed after you opened this page/);
  });
});

const AFTER = '2026-12-02T09:00:00.000Z';
/** As the API: a change of what was seen before is refused. */
const checked = async (id: string, body: UpdateLibraryItemBody) => {
  const { seenUpdatedAt, ...changes } = body;
  const isStale = seenUpdatedAt !== undefined && seenUpdatedAt !== stored.updatedAt;
  if (isStale && changes.title !== stored.title) {
    return { ok: false, kind: 'conflict' };
  }
  await change(id, changes);
  stored = { ...stored, updatedAt: AFTER };
  return { ok: true, data: stored };
};

describe('the change that follows a new page renamed here, when its answer is lost', () => {
  /** The first add and the change after it get no answer; `lands` says if that change arrived. */
  async function lost(lands: boolean) {
    api.addLibraryItem.mockResolvedValueOnce(LOST).mockImplementation(async () => ({
      ok: true,
      data: stored,
    }));
    api.fetchLibraryItem.mockImplementation(async () => ({ ok: true, data: stored }));
    api.changeLibraryItem
      .mockImplementationOnce(async (id: string, body: UpdateLibraryItemBody) => {
        if (lands) {
          await checked(id, body);
        }
        return LOST;
      })
      .mockImplementation(checked);
    const shown = show();
    act(() => shown.current.write());
    await write(shown, 'Our plan');
    await write(shown, 'Our plan for spring');
    return shown;
  }

  it('is still checked, so what was saved there meanwhile stays', async () => {
    const shown = await lost(false);
    stored = { ...pageItem('Theirs now'), updatedAt: AFTER };

    await write(shown, 'Our plan for summer');

    expect(stored.title).toBe('Theirs now');
    expect(shown.current.meanwhile).toMatch(/was changed after you opened this page.*Theirs now/);
  });

  it('is followed by the next words when it did arrive', async () => {
    const shown = await lost(true);

    await write(shown, 'Our plan for summer');

    expect(shown.current.meanwhile).toBeNull();
    expect(stored.title).toBe('Our plan for summer');
  });
});

describe('a save over an earlier try whose answer says nothing of what is stored', () => {
  const SEEN = () => pageItem('Our plan').updatedAt;
  const theirs = (): LibraryItem => ({ ...pageItem('Theirs now'), updatedAt: AFTER });

  it.each([
    ['refused, and then not read again', { ok: false, kind: 'conflict' }],
    ['answered with a failure', { ok: false, kind: 'error' }],
    ['not answered', LOST],
  ])('stays checked when it was %s', async (_, answer) => {
    api.addLibraryItem.mockResolvedValueOnce(LOST).mockImplementation(async () => ({
      ok: true,
      data: stored,
    }));
    api.fetchLibraryItem.mockResolvedValue(LOST);
    api.changeLibraryItem.mockImplementationOnce(async () => {
      stored = theirs();
      return answer;
    });
    api.changeLibraryItem.mockResolvedValue({ ok: false, kind: 'conflict' });
    const shown = show();
    act(() => shown.current.write());
    await write(shown, 'Our plan');
    await write(shown, 'Our plan for spring');
    api.fetchLibraryItem.mockImplementation(async () => ({ ok: true, data: stored }));

    await write(shown, 'Our plan for summer');

    expect(sent().at(-1)).toMatchObject({ title: 'Our plan for summer', seenUpdatedAt: SEEN() });
    expect(stored.title).toBe('Theirs now');
    expect(shown.current.meanwhile).toMatch(/was changed after you opened this page.*Theirs now/);
  });
});

describe('a new page whose add got no answer, renamed, and changed by someone before the save', () => {
  const read = async () => ({ ok: true, data: stored });

  /** The save over the added page is refused, and what is there then cannot be read. */
  async function refusedUnread() {
    api.addLibraryItem.mockResolvedValueOnce(LOST).mockImplementation(read);
    api.changeLibraryItem.mockImplementation(checked);
    api.changeLibraryItem.mockImplementationOnce(
      async (id: string, body: UpdateLibraryItemBody) => {
        stored = { ...pageItem('Theirs now'), updatedAt: AFTER };
        return checked(id, body);
      },
    );
    api.fetchLibraryItem.mockResolvedValueOnce(LOST).mockImplementation(read);
    const shown = show();
    act(() => shown.current.write());
    await write(shown, 'Our plan');
    await write(shown, 'Our plan for spring');
    return shown;
  }
  const seen = () => ({ seenUpdatedAt: pageItem('Our plan').updatedAt });

  it.each([
    ['the next typing', (shown: Shown) => write(shown, 'Our plan for summer')],
    ['Done', close],
  ])('leaves their words at %s', async (_, goes) => {
    const shown = await refusedUnread();

    await goes(shown);

    expect(sent().at(-1)).toMatchObject(seen());
    expect(stored.title).toBe('Theirs now');
    expect(shown.current.open).not.toBeNull();
    expect(shown.current.meanwhile).toMatch(/was changed after you opened this page.*Theirs now/);
  });

  it('does not take Done for saved while what is there cannot be read', async () => {
    const shown = await refusedUnread();
    api.fetchLibraryItem.mockResolvedValue(LOST);
    let isKept: boolean | undefined;

    await act(async () => {
      isKept = await shown.current.close();
    });

    expect(isKept).toBe(false);
    expect(shown.current.open).not.toBeNull();
    expect(sent().at(-1)).toMatchObject(seen());
    expect(stored.title).toBe('Theirs now');
  });
});
