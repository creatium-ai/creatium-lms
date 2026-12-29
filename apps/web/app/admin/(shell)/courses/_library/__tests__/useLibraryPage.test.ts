import type { AddLibraryItemBody, UpdateLibraryItemBody } from '@open-lms/contracts';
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
const REPLACEMENT_PAGE = '6f1f3f0e-0d5c-4c55-9d0c-0c3f3a0b7a04';
const LOST = { ok: false, kind: 'unavailable', reason: 'network' };
const pageItem = (title: string): LibraryItem =>
  aLibraryItem({ id: ID, title, content: { kind: 'page', pageId: PAGE } });

/** What the library has. */
let stored: LibraryItem;
let changes: number;
const put = (fields: object) => {
  changes += 1;
  const updatedAt = new Date(Date.UTC(2026, 11, 1, 0, 0, changes)).toISOString();
  stored = { ...stored, ...fields, updatedAt };
};
/** As the API: a change of what was seen before is refused. */
const change = async (_id: string, { seenUpdatedAt, ...body }: UpdateLibraryItemBody) => {
  const isStale = seenUpdatedAt !== undefined && seenUpdatedAt !== stored.updatedAt;
  const changedPage =
    body.content?.kind === 'page' &&
    (stored.content.kind !== 'page' || body.content.pageId !== stored.content.pageId);
  if (isStale && (changedPage || (body.title !== undefined && body.title !== stored.title))) {
    return { ok: false, kind: 'conflict' };
  }
  put(body);
  return { ok: true, data: stored };
};
const rename = (title: string) => put({ title });
const sent = () =>
  api.changeLibraryItem.mock.calls.map(([, { seenUpdatedAt: _, ...body }]) => body as unknown);

/** What the last change was checked against. */
const seen = () =>
  (api.changeLibraryItem.mock.lastCall?.[1] as UpdateLibraryItemBody).seenUpdatedAt;
const FIRST_READ = pageItem('Our plan').updatedAt;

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
  changes = 0;
  api.fetchLibraryItem.mockImplementation(async () => ({ ok: true, data: stored }));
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

describe('a page of the library that two people give a new name', () => {
  const THEIRS = 'Our plan for spring';
  const MINE = 'Our new plan';
  async function clash(pageId = PAGE): Promise<Shown> {
    const shown = goOn();
    rename(THEIRS);
    await write(shown, MINE, pageId);
    await close(shown);
    return shown;
  }
  const settle = (shown: Shown, title?: string) =>
    act(async () => shown.current.renamed?.settle(title));

  it('keeps the first name, and the second person hears of it', async () => {
    const shown = await clash();
    expect(stored.title).toBe(THEIRS);
    expect(shown.current.renamed?.title).toBe(THEIRS);
    expect(shown.current.open).not.toBeNull();
  });

  it('keeps the words of the second one all the same', async () => {
    await clash(NEW_PAGE);
    expect(stored).toMatchObject({ title: THEIRS, content: { kind: 'page', pageId: NEW_PAGE } });
  });

  it.each([
    ['the name that was there', THEIRS, THEIRS],
    ['their own', undefined, MINE],
  ])('takes %s when the second one says so', async (_whose, chosen, title) => {
    const shown = await clash();
    await settle(shown, chosen);
    expect(shown.current.renamed).toBeUndefined();
    await close(shown);
    expect(stored.title).toBe(title);
    expect(shown.current.open).toBeNull();
  });

  it('does not take a name of their own, whose answer was lost, for that of someone else', async () => {
    const shown = goOn();
    api.changeLibraryItem.mockImplementationOnce(async (id, body) => {
      await change(id, body);
      return LOST;
    });
    await write(shown, MINE);
    await write(shown, 'Our newest plan');
    await close(shown);
    expect(stored.title).toBe('Our newest plan');
    expect(shown.current.renamed).toBeUndefined();
  });

  /** Their name arrives after the page was read for the save, which is then refused. */
  async function refused(): Promise<Shown> {
    const shown = goOn();
    api.fetchLibraryItem.mockImplementationOnce(async () => {
      const data = stored;
      rename(THEIRS);
      return { ok: true, data };
    });
    await write(shown, MINE);
    return shown;
  }

  it('checks the next name too when what is there cannot be read after a refusal', async () => {
    const shown = await refused();
    api.fetchLibraryItem.mockResolvedValueOnce(LOST);
    await close(shown);
    expect(shown.current.open).not.toBeNull();
    await write(shown, 'Our newest plan');
    expect(stored.title).toBe(THEIRS);
    expect(shown.current.renamed?.title).toBe(THEIRS);
  });

  it('writes nothing over a name that came between the look and the save', async () => {
    const shown = await refused();
    expect(stored.title).toBe(THEIRS);
    await close(shown);
    expect(shown.current.renamed?.title).toBe(THEIRS);
  });
});

describe('writing a new page of the library', () => {
  it('does not restore the original page on Done after a title-only save', async () => {
    api.addLibraryItem.mockResolvedValue({ ok: true, data: stored });
    const shown = show();
    act(() => shown.current.write());
    await write(shown, 'Our plan');
    put({ content: { kind: 'page', pageId: NEW_PAGE } });
    await write(shown, 'Our new plan');
    await close(shown);

    expect(sent()).toEqual([{ title: 'Our new plan' }]);
    expect(stored.content).toEqual({ kind: 'page', pageId: NEW_PAGE });
    expect(shown.current.open).toBeNull();
  });

  it('checks the version when replacing page content', async () => {
    const shown = goOn();
    api.changeLibraryItem.mockImplementationOnce(async (id, body) => {
      put({ content: { kind: 'link', url: 'https://example.org/replaced' } });
      return change(id, body);
    });
    await write(shown, 'Our plan', NEW_PAGE);
    expect(seen()).toBe(FIRST_READ);
    expect(stored.content.kind).toBe('link');
    expect(shown.current.meanwhile).toMatch(/Done again/);
  });

  it('does not treat a lost save as permission to overwrite a replacement link', async () => {
    const shown = goOn();
    api.changeLibraryItem.mockResolvedValueOnce(LOST);
    await write(shown, 'Our plan', NEW_PAGE);
    put({ content: { kind: 'link', url: 'https://example.org/replaced' } });
    await close(shown);
    expect(stored.content.kind).toBe('link');
    expect(shown.current.meanwhile).toMatch(/Done again/);
  });

  it('retries a lost page change when the original page is still there', async () => {
    const shown = goOn();
    api.changeLibraryItem.mockResolvedValueOnce(LOST);
    await write(shown, 'Our plan', NEW_PAGE);
    await close(shown);
    expect(stored.content).toEqual({ kind: 'page', pageId: NEW_PAGE });
    expect(shown.current.open).toBeNull();
  });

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

    expect(sent()).toEqual([{ title: 'Our plan', content: { kind: 'page', pageId: NEW_PAGE } }]);
    expect(seen()).toBe(theirs().updatedAt);
    expect(stored).toMatchObject({ title: 'Our plan', content: { pageId: NEW_PAGE } });
    expect(shown.current.open).toBeNull();
    expect(added).toHaveBeenCalledWith('Our plan');
  });

  it('asks again if the page was replaced after the warning', async () => {
    const { shown } = await retried();
    put({ content: { kind: 'link', url: 'https://example.org/replaced' } });
    await close(shown);
    expect(stored.content.kind).toBe('link');
    expect(shown.current.meanwhile).toMatch(/Done again/);
    expect(shown.current.open).not.toBeNull();
  });

  it('checks each version shown before Done can replace it', async () => {
    const { shown } = await retried();
    const replacement = { kind: 'page', pageId: REPLACEMENT_PAGE };
    put({ title: 'Newer title', content: replacement });
    const after = stored.updatedAt;

    await close(shown);

    expect(stored.title).toBe('Newer title');
    expect(stored.content).toEqual(replacement);
    expect(shown.current.renamed).toBeUndefined();
    expect(shown.current.meanwhile).toMatch(/Newer title/);
    expect(shown.current.open).not.toBeNull();
    await close(shown);
    expect(seen()).toBe(after);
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

  it('asks again if a newer page brings back the title from before the warning', async () => {
    const { shown } = await retried();
    await write(shown, 'My new title', NEW_PAGE);
    const replacement = { kind: 'page', pageId: REPLACEMENT_PAGE };
    put({ title: 'Our plan', content: replacement });

    await close(shown);

    expect(stored.title).toBe('Our plan');
    expect(stored.content).toEqual(replacement);
    expect(shown.current.meanwhile).toMatch(/Our plan/);
    expect(sent()).toHaveLength(1);
  });
});

describe('a new page whose first answer was lost and that gets another name', () => {
  /** As the API does: a try that comes again writes nothing, and answers what is there. */
  function losingTheFirst(between: () => void = () => undefined) {
    api.addLibraryItem.mockImplementation(async () => ({ ok: true, data: stored }));
    api.addLibraryItem.mockImplementationOnce(async ({ title, content }: AddLibraryItemBody) => {
      put({ title, content });
      between();
      return LOST;
    });
    const shown = show();
    act(() => shown.current.write());
    return shown;
  }
  const settle = (shown: Shown, title?: string) =>
    act(async () => shown.current.renamed?.settle(title));

  it('is renamed at once, though the first try did arrive', async () => {
    const shown = losingTheFirst();
    await write(shown, 'Our plan');
    await write(shown, 'Our new plan');
    await write(shown, 'Our newest plan');
    await close(shown);
    expect(stored.title).toBe('Our newest plan');
    expect(shown.current).toMatchObject({ open: null, meanwhile: null, renamed: undefined });
  });

  it.each([
    ['theirs', 'Theirs now', 'Theirs now'],
    ['mine', undefined, 'Our new plan'],
  ])('asks whose name it keeps when a colleague gave it one: %s', async (_, chosen, title) => {
    const shown = losingTheFirst(() => rename('Theirs now'));
    await write(shown, 'Our plan');
    await write(shown, 'Our new plan');
    await close(shown);
    expect(stored.title).toBe('Theirs now');
    expect(shown.current.renamed?.title).toBe('Theirs now');
    // Words that say to press Done again would be wrong: that does not choose.
    expect(shown.current.meanwhile).toBeNull();
    await close(shown);
    expect(stored.title).toBe('Theirs now');
    expect(shown.current.open).not.toBeNull();

    await settle(shown, chosen);
    await close(shown);
    expect(stored.title).toBe(title);
    expect(shown.current.open).toBeNull();
  });

  it('hears of a name from after the one it was told of', async () => {
    const shown = losingTheFirst(() => rename('Theirs now'));
    await write(shown, 'Our plan', NEW_PAGE);
    put({ content: { kind: 'page', pageId: PAGE } });
    await close(shown);
    expect(shown.current.meanwhile).toMatch(/“Theirs now”.*Its words there are not these/);
    rename('Theirs again');
    await close(shown);
    expect(stored.title).toBe('Theirs again');
    expect(shown.current.renamed?.title).toBe('Theirs again');
    expect(shown.current.meanwhile).toBeNull();
  });
});

describe('a name from someone else that came with another answer', () => {
  it('is not taken for one the writer knows', async () => {
    const shown = goOn();
    rename('Our plan for spring');
    await write(shown, 'Our plan', NEW_PAGE);
    await write(shown, 'Our new plan', NEW_PAGE);
    expect(stored.title).toBe('Our plan for spring');
    expect(shown.current.renamed?.title).toBe('Our plan for spring');
  });

  it('can still be chosen from when the answer to Done is lost', async () => {
    const shown = goOn();
    rename('Our plan for spring');
    await write(shown, 'Our new plan');
    api.fetchLibraryItem.mockResolvedValueOnce(LOST);
    await close(shown);
    expect(shown.current.open).not.toBeNull();
    expect(shown.current.renamed?.title).toBe('Our plan for spring');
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
    expect(sent()).toEqual([{ title: 'Our plan for spring' }]);
    expect(seen()).toBe(FIRST_READ);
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
    expect(shown.current.renamed?.title).toBe('Theirs now');
  });
});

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
          await change(id, body);
        }
        return LOST;
      })
      .mockImplementation(change);
    const shown = show();
    act(() => shown.current.write());
    await write(shown, 'Our plan');
    await write(shown, 'Our plan for spring');
    return shown;
  }

  it('is still checked, so what was saved there meanwhile stays', async () => {
    const shown = await lost(false);
    rename('Theirs now');

    await write(shown, 'Our plan for summer');

    expect(stored.title).toBe('Theirs now');
    expect(shown.current.renamed?.title).toBe('Theirs now');
  });

  it('is followed by the next words when it did arrive', async () => {
    const shown = await lost(true);

    await write(shown, 'Our plan for summer');

    expect(shown.current.meanwhile).toBeNull();
    expect(stored.title).toBe('Our plan for summer');
  });
});

describe('a save over an earlier try whose answer says nothing of what is stored', () => {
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
      rename('Theirs now');
      return answer;
    });
    api.changeLibraryItem.mockResolvedValue({ ok: false, kind: 'conflict' });
    const shown = show();
    act(() => shown.current.write());
    await write(shown, 'Our plan');
    await write(shown, 'Our plan for spring');
    api.fetchLibraryItem.mockImplementation(async () => ({ ok: true, data: stored }));

    await write(shown, 'Our plan for summer');

    expect(sent().at(-1)).toEqual({ title: 'Our plan for summer' });
    expect(seen()).toBe(FIRST_READ);
    expect(stored.title).toBe('Theirs now');
    expect(shown.current.renamed?.title).toBe('Theirs now');
  });
});

describe('a new page whose add got no answer, renamed, and changed by someone before the save', () => {
  const read = async () => ({ ok: true, data: stored });

  /** The save over the added page is refused, and what is there then cannot be read. */
  async function refusedUnread() {
    api.addLibraryItem.mockResolvedValueOnce(LOST).mockImplementation(read);
    api.changeLibraryItem.mockImplementation(change);
    api.changeLibraryItem.mockImplementationOnce(
      async (id: string, body: UpdateLibraryItemBody) => {
        rename('Theirs now');
        return change(id, body);
      },
    );
    api.fetchLibraryItem.mockResolvedValueOnce(LOST).mockImplementation(read);
    const shown = show();
    act(() => shown.current.write());
    await write(shown, 'Our plan');
    await write(shown, 'Our plan for spring');
    return shown;
  }

  it.each([
    ['the next typing', (shown: Shown) => write(shown, 'Our plan for summer')],
    ['Done', close],
  ])('leaves their words at %s', async (_, goes) => {
    const shown = await refusedUnread();

    await goes(shown);

    expect(seen()).toBe(FIRST_READ);
    expect(stored.title).toBe('Theirs now');
    expect(shown.current.open).not.toBeNull();
    expect(shown.current.renamed?.title).toBe('Theirs now');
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
    expect(seen()).toBe(FIRST_READ);
    expect(stored.title).toBe('Theirs now');
  });
});
