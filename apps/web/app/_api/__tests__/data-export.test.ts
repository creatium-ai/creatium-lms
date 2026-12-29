// @vitest-environment node
import { expect, it, vi } from 'vitest';
import { fetchMyData, fetchPersonData } from '../data-export';

const ID = '0f8fad5b-d9cb-469f-a165-70867728950e';
const zip = () => vi.fn<typeof fetch>(async () => new Response('PK'));
const context = (send: typeof fetch) => ({ token: 'a.b', baseUrl: 'http://api.test', fetch: send });
const asked = (send: ReturnType<typeof zip>) => send.mock.calls.map(([url]) => String(url));

it('asks for the data of one person, or for one’s own', async () => {
  const send = zip();
  expect(await fetchPersonData(ID, context(send))).toMatchObject({ ok: true });
  expect(await fetchMyData(context(send))).toMatchObject({ ok: true });
  expect(asked(send)).toEqual([
    `http://api.test/people/${ID}/data-export`,
    'http://api.test/me/data-export',
  ]);
});

it('waits less than a proxy does, so people see our words and not its error page', async () => {
  const timeout = vi.spyOn(AbortSignal, 'timeout');
  const session = context(zip());
  await fetchPersonData(ID, session);
  await fetchMyData(session);
  expect(timeout.mock.calls.map(([ms]) => ms)).toEqual([180_000, 180_000]);
  timeout.mockRestore();
});

it('asks nothing for an id that is none', async () => {
  const send = zip();
  const answer = await fetchPersonData('../me', context(send));
  expect(answer).toMatchObject({ ok: false, failure: { status: 404 } });
  expect(send).not.toHaveBeenCalled();
});
