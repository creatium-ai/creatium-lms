import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { PageVersion, PageVersions, SavedPage } from '@open-lms/contracts';
import { lessonPageAnswer } from '../../mock-api/lesson-pages.ts';

const doc = { type: 'doc', content: [] };
const edited = { type: 'doc', content: [{ type: 'horizontalRule' }] };

function caller(role) {
  const headers = { authorization: 'Bearer ' + role + '~' + randomUUID() };
  return (method, path, body) =>
    lessonPageAnswer({ method, headers }, '/lesson-pages' + path, body);
}

test('restoring also makes a version of the page it replaces', () => {
  const ask = caller('author');
  const { id, revision } = SavedPage.parse(ask('POST', '', { doc }).body);
  const path = '/' + id;
  const list = () => PageVersions.parse(ask('GET', path + '/versions').body).versions;
  assert.deepEqual(list(), []);
  assert.equal(ask('PUT', path, { revision, doc: edited }).status, 200);
  const version = path + '/versions/' + list()[0].id;
  assert.deepEqual(PageVersion.parse(ask('GET', version).body).doc, doc);
  const restore = version + '/restore';
  assert.equal(ask('POST', restore, { revision }).body.error.code, 'page_changed');
  assert.equal(ask('POST', restore, { revision: 2 }).body.revision, 3);
  assert.deepEqual(ask('GET', path).body.doc, doc);
  assert.deepEqual(ask('GET', path + '/versions/' + list()[0].id).body.doc, edited);
  assert.equal(list().length, 2);
});

test('isolates pages by caller and checks access and restore bodies', () => {
  const ask = caller('author');
  const { id } = ask('POST', '', { doc }).body;
  const path = '/' + id;
  assert.equal(caller('learner')('GET', path).status, 403);
  assert.equal(caller('author')('GET', path).status, 404);
  ask('PUT', path, { revision: 1, doc: edited });
  const [version] = ask('GET', path + '/versions').body.versions;
  const restore = path + '/versions/' + version.id + '/restore';
  assert.equal(ask('POST', restore, { revision: 2, doc }).status, 400);
});
