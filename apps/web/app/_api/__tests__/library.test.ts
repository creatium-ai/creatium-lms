// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { aLibraryItem, LIBRARY_ITEM_ID } from '../../../test/library';
import {
  addLibraryItem,
  changeLibraryItem,
  fetchLibrary,
  setLibraryItemArchived,
} from '../library';

vi.mock('next/headers', () => ({ cookies: async () => ({ get: () => undefined }) }));

const answering = (status: number, body: unknown) =>
  vi.fn(async (_url: string, _init: RequestInit) => new Response(JSON.stringify(body), { status }));
const session = (send: ReturnType<typeof answering>) => ({
  token: 't',
  baseUrl: 'http://api.test',
  fetch: send as unknown as typeof fetch,
});

describe('the library API', () => {
  it('asks for a page of the library with the query it is given', async () => {
    const page = { items: [aLibraryItem()], nextCursor: null, total: 1 };
    const send = answering(200, page);
    expect(await fetchLibrary('search=price&limit=6', session(send))).toEqual({
      ok: true,
      data: page,
    });
    expect(send.mock.calls[0]?.[0]).toBe('http://api.test/library-items?search=price&limit=6');
  });

  it('keeps the list when one item is of a type this build does not know', async () => {
    const newer = { ...aLibraryItem(), content: { kind: 'hologram', url: 'x' } };
    const send = answering(200, { items: [newer, aLibraryItem()], nextCursor: null, total: 2 });
    const answer = await fetchLibrary('limit=6', session(send));
    expect(answer.ok && answer.data.items.map((item) => item.content.kind)).toEqual([
      'other',
      'link',
    ]);
  });

  it('preserves known package kinds and still falls back for future kinds', async () => {
    const kinds = ['scorm', 'cmi5', 'hologram'];
    const items = kinds.map((kind) => ({ ...aLibraryItem(), content: { kind } }));
    const send = answering(200, { items, nextCursor: null, total: items.length });
    const answer = await fetchLibrary('limit=6', session(send));
    expect(answer.ok && answer.data.items.map((item) => item.content)).toEqual([
      { kind: 'scorm' },
      { kind: 'cmi5' },
      { kind: 'other' },
    ]);
  });

  it('sends a new item', async () => {
    const send = answering(201, aLibraryItem());
    const body = {
      title: 'Our pricing page',
      description: null,
      content: {
        kind: 'link' as const,
        url: 'https://learn.example.org/price',
        completionRule: 'on_confirm' as const,
      },
      thumbnailUrl: null,
    };
    expect(await addLibraryItem(body, session(send))).toMatchObject({ ok: true });
    const [url, init] = send.mock.calls[0] ?? [];
    expect([init?.method, url]).toEqual(['POST', 'http://api.test/library-items']);
    expect(JSON.parse(String(init?.body))).toEqual(body);
  });

  it('sends only what changed of an item', async () => {
    const send = answering(200, aLibraryItem({ title: 'Prices' }));
    expect(
      await changeLibraryItem(LIBRARY_ITEM_ID, { title: 'Prices' }, session(send)),
    ).toMatchObject({ ok: true, data: { title: 'Prices' } });
    const [url, init] = send.mock.calls[0] ?? [];
    expect([init?.method, url]).toEqual([
      'PATCH',
      `http://api.test/library-items/${LIBRARY_ITEM_ID}`,
    ]);
    expect(JSON.parse(String(init?.body))).toEqual({ title: 'Prices' });
  });

  it.each([
    [true, 'archive'],
    [false, 'restore'],
  ])('puts an item away or offers it again: archived %s', async (archived, action) => {
    const send = answering(200, aLibraryItem());
    await setLibraryItemArchived(LIBRARY_ITEM_ID, archived, session(send));
    const [url, init] = send.mock.calls[0] ?? [];
    expect([init?.method, url]).toEqual([
      'POST',
      `http://api.test/library-items/${LIBRARY_ITEM_ID}/${action}`,
    ]);
  });
});
