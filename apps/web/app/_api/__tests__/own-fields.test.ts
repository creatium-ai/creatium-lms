// @vitest-environment node
import { expect, it, vi } from 'vitest';
import { NUMBER } from '../../../test/own-fields';
import { deleteOwnField, fetchOwnFields } from '../own-fields';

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

it('hands on what stands for the people who would lose something, and nothing else of the text', async () => {
  const hash = 'a'.repeat(64);
  const refusal = (message: string) => ({
    code: 'conflict',
    message: 'text of the API',
    details: [
      { path: 'people', message: '2 people have "Sales"' },
      { path: 'seenPeopleHash', message },
    ],
  });
  const answer = (message: string) => ({
    ...{ token: 't', baseUrl: 'http://api.test' },
    fetch: () => Promise.resolve(Response.json({ error: refusal(message) }, { status: 409 })),
  });
  const paths = ['people', 'seenPeopleHash'];
  const seen = { revision: 1, peopleHash: hash };
  expect(await deleteOwnField(NUMBER.id, seen, answer(hash))).toEqual({
    ...{ ok: false, kind: 'conflict', paths, peopleHash: hash },
  });
  expect(await deleteOwnField(NUMBER.id, seen, answer('<b>no hash</b>'))).toEqual({
    ...{ ok: false, kind: 'conflict', paths },
  });
});
