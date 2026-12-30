// @vitest-environment node
import { expect, it, vi } from 'vitest';
import { NUMBER } from '../../../test/own-fields';
import { fetchOwnFields } from '../own-fields';

it('asks for the fields about people, and drops what it does not know', async () => {
  const send = vi.fn<typeof fetch>(() =>
    Promise.resolve(
      Response.json({ items: [{ ...NUMBER, later: true }], order: '0123456789abcdef' }),
    ),
  );
  const session = { token: 't', baseUrl: 'http://api.test', fetch: send };
  expect(await fetchOwnFields(session)).toEqual({
    ok: true,
    data: { items: [NUMBER], order: '0123456789abcdef' },
  });
  expect(send.mock.calls[0]?.[0]).toBe('http://api.test/own-fields?about=person');
});
