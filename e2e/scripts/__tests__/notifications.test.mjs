import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { readFileSync } from 'node:fs';
import { Readable } from 'node:stream';
import { test } from 'node:test';
import { URL } from 'node:url';
import { answerNotifications, isNotificationsPath } from '../../mock-api/notifications.ts';

const journey = new URL('../../specs/journeys/notifications.spec.ts', import.meta.url);
const admin = '/admin/notifications';
const mine = '/me/notifications';
const manager = 'it-admin';
const learner = 'learner';

test('the journeys find both confirmation prompts by their role and name', () => {
  const source = readFileSync(journey, 'utf8');
  const prompts = source.matchAll(/getByRole\('(\w+)',\s*\{\s*name: '([^']+\?)'/g);
  assert.deepEqual(
    Array.from(prompts, ([, role, name]) => [role, name]),
    [
      ['alertdialog', 'Send to everyone?'],
      ['alertdialog', 'Cancel this notification?'],
    ],
  );
});

async function request(person, method, path, body) {
  assert.ok(isNotificationsPath(path));
  const req = Readable.from(body ? [Buffer.from(JSON.stringify(body))] : []);
  req.method = method;
  req.headers = { authorization: `Bearer ${person}~notification-test` };
  let result;
  const res = {
    writeHead(status) {
      result = { status };
    },
    end(data) {
      if (data) {
        result.body = JSON.parse(data);
      }
    },
  };
  await answerNotifications(req, res, new URL(path, 'https://example.test'));
  return result;
}

test('the mock shares sent messages, read counts and cancellations across sign-ins', async () => {
  const draft = { title: 'Safety', message: 'Read this.', audience: { kind: 'everyone' } };
  const send = (body) => request(manager, 'POST', admin, body);
  const read = (person, path) => request(person, 'GET', path).then((answer) => answer.body);
  const sent = await send(draft);
  const later = await send({ ...draft, sendAt: new Date(Date.now() + 86400000).toISOString() });
  assert.equal(sent.status, 201);
  assert.equal(later.body.state, 'scheduled');
  assert.deepEqual(await read(learner, mine + '/unopened'), { count: 1 });
  const inbox = await read(learner, mine);
  assert.deepEqual(
    inbox.items.map((item) => item.id),
    [sent.body.id],
  );
  assert.equal((await request(learner, 'PUT', mine + '/opened')).status, 204);
  assert.equal((await request(manager, 'DELETE', admin + '/' + later.body.id)).status, 204);
  const { items } = await read(manager, admin);
  assert.deepEqual(items, [{ ...sent.body, opened: 1 }]);
});

test('saved groups keep their audience after deletion and results hide small teams', async () => {
  const get = (path) => request(manager, 'GET', path).then((answer) => answer.body);
  const post = (path, body) => request(manager, 'POST', path, body);
  const { items } = await get(admin + '/people?search=Rin');
  assert.equal(items.length, 1);
  const groups = admin + '/groups';
  const saved = await post(groups, { name: 'North crew', ids: [items[0].id] });
  const audience = { kind: 'group', id: saved.body.id };
  const sent = await post(admin, { title: 'Practice', message: 'Join us.', audience });
  assert.equal(sent.status, 201);
  assert.equal((await request(manager, 'DELETE', groups + '/' + audience.id)).status, 204);
  const path = admin + '/' + sent.body.id;
  assert.deepEqual(await get(path + '/result'), {
    title: 'Practice',
    recipients: 1,
    opened: 0,
    teams: [],
    reminder: 'early',
  });
  assert.equal((await post(path + '/remind')).status, 409);
});
