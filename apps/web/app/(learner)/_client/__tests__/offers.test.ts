import { afterEach, expect, it, vi } from 'vitest';
import { fetchOffers } from '../offers';

afterEach(() => vi.unstubAllGlobals());

it('asks this site for more courses to join, each with its picture', async () => {
  const id = '00000000-0000-4000-8000-000000000003';
  const coverVersion = '00000000-0000-4000-8000-0000000000c1';
  const course = { id, title: 'Closing', category: null, coverPhoto: null, coverVersion };
  const send = vi.fn<typeof fetch>(async () =>
    Response.json({ items: [course], nextCursor: 'later' }),
  );
  vi.stubGlobal('fetch', send);
  const cover = `/learner-api/me/courses/${id}/picture?v=${coverVersion}`;
  expect(await fetchOffers('next page')).toEqual({
    ok: true,
    data: { items: [{ id, title: 'Closing', cover }], nextCursor: 'later' },
  });
  expect(send.mock.calls[0]?.[0]).toBe('/learner-api/me/catalog?cursor=next+page&codes=true');
});
