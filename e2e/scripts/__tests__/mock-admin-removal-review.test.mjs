import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import { after, before, test } from 'node:test';
import { URL } from 'node:url';
import { FIXTURES } from '../../mock-api/people-data.ts';
import { answerPeople } from '../../mock-api/people.ts';

let server;
let origin;
before(async () => {
  server = createServer((req, res) => answerPeople(req, res, new URL(req.url, origin)));
  await new Promise((ready) => server.listen(0, '127.0.0.1', ready));
  origin = `http://127.0.0.1:${server.address().port}`;
});
after(() => server.close());

test('the mock refuses an obsolete combined Admin review without removing either grant', async () => {
  const headers = {
    authorization: `Bearer it-admin~${randomUUID()}`,
    'content-type': 'application/json',
  };
  const person = `${origin}/people/${FIXTURES.plain}`;
  const call = (method, path, input) =>
    globalThis.fetch(`${person}${path}`, { method, headers, body: JSON.stringify(input) });
  const review = async () => {
    const response = await call('GET', '?roleReview=true');
    assert.equal(response.status, 200);
    return (await response.json()).adminGrantReview;
  };

  assert.equal((await call('PUT', '/roles/admin')).status, 200);
  const previous = await review();
  assert.match(previous.admin, /^[a-f0-9-]{36}$/);
  assert.equal(previous.itAdmin, null);
  assert.equal((await call('PUT', '/roles/it_admin')).status, 200);
  const current = await review();
  const stale = await call('POST', '/roles/remove-admin', { adminGrantReview: previous });
  assert.equal(stale.status, 409);
  assert.equal((await stale.json()).error.details[0].path, 'body.adminGrantReview');
  assert.deepEqual(await review(), current);

  const done = await call('POST', '/roles/remove-admin', { adminGrantReview: current });
  assert.equal(done.status, 200);
  assert.deepEqual((await done.json()).adminGrantReview, { admin: null, itAdmin: null });
  assert.deepEqual(await review(), { admin: null, itAdmin: null });
});
