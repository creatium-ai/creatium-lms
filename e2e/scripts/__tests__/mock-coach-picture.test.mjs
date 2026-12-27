// The mock must refuse a picture of the coach as the real API does (see
// apps/api/src/routes/ai-coach.ts), or the journey of two admins proves nothing.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import { after, before, test } from 'node:test';
import { URL } from 'node:url';
import { answerAiCoach } from '../../mock-api/ai-coach.ts';

const [ADA, BEA] = ['QURB', 'QkVB'].map((data) => ({ contentType: 'image/png', data }));
const PATH = '/admin/ai-coach/picture';
let server;
let origin;

before(async () => {
  server = createServer((req, res) => answerAiCoach(req, res, new URL(req.url, origin)));
  await new Promise((ready) => server.listen(0, '127.0.0.1', ready));
  origin = `http://127.0.0.1:${server.address().port}`;
});
after(() => server.close());

/** Each test has a coach of its own. */
function coach() {
  const headers = { authorization: `Bearer it-admin~${randomUUID()}` };
  const call = (path, init) => globalThis.fetch(origin + path, { headers, ...init });
  const query = (seen) => (seen === undefined ? '' : `?seenPicture=${seen}`);
  return {
    put: (picture, seen) =>
      call(PATH + query(seen), { method: 'PUT', body: JSON.stringify(picture) }),
    remove: (seen) => call(PATH + query(seen), { method: 'DELETE' }),
    now: async () => (await (await call('/me/ai-coach')).json()).picture?.version ?? 'none',
  };
}

test('a picture is replaced and removed by who saw the one before', async () => {
  const { put, remove, now } = coach();
  assert.equal((await put(ADA, 'none')).status, 200);
  assert.equal((await put(BEA, await now())).status, 200);
  assert.equal((await remove(await now())).status, 200);
  assert.equal(await now(), 'none');
});

test('one that was never seen is neither replaced nor removed', async () => {
  const { put, remove, now } = coach();
  await put(ADA);
  const theirs = await now();
  for (const answer of [await put(BEA, 'none'), await remove(randomUUID())]) {
    assert.equal(answer.status, 409);
    const { error } = await answer.json();
    assert.equal(error.code, 'conflict');
    assert.deepEqual(
      error.details.map(({ path }) => path),
      ['picture'],
    );
  }
  assert.equal(await now(), theirs);
});

test('the same picture sent again is no conflict, and stays as it is', async () => {
  const { put, now } = coach();
  await put(ADA, 'none');
  const version = await now();
  assert.equal((await put(ADA, 'none')).status, 200);
  assert.equal(await now(), version);
});
