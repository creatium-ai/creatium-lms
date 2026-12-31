import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { bookDoc, PageVersion, PageVersions, SavedPage } from '@open-lms/contracts';
import { lessonPageAnswer } from '../../mock-api/lesson-pages.ts';

const doc = { type: 'doc', content: [] };
const edited = { type: 'doc', content: [{ type: 'horizontalRule' }] };

function caller(role) {
  const headers = { authorization: 'Bearer ' + role + '~' + randomUUID() };
  return (method, path, body) =>
    lessonPageAnswer({ method, headers }, '/lesson-pages' + path, body);
}

test('recent edits merge until a replacement explicitly keeps the previous words', () => {
  const ask = caller('author');
  const { id } = ask('POST', '', { doc }).body;
  const path = '/' + id;
  const list = () => ask('GET', path + '/versions').body.versions;
  ask('PUT', path, { revision: 1, doc: edited });
  assert.deepEqual(list(), []);
  ask('PUT', path, { revision: 2, doc, keepPrevious: true });
  assert.equal(list().length, 1);
  assert.deepEqual(ask('GET', path + '/versions/' + list()[0].id).body.doc, edited);
});

test('restoring also makes a version of the page it replaces', () => {
  const ask = caller('author');
  const { id, revision } = SavedPage.parse(ask('POST', '', { doc }).body);
  const path = '/' + id;
  const list = () => PageVersions.parse(ask('GET', path + '/versions').body).versions;
  assert.deepEqual(list(), []);
  assert.equal(ask('PUT', path, { revision, doc: edited, keepPrevious: true }).status, 200);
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
  ask('PUT', path, { revision: 1, doc: edited, keepPrevious: true });
  const [version] = ask('GET', path + '/versions').body.versions;
  const restore = path + '/versions/' + version.id + '/restore';
  assert.equal(ask('POST', restore, { revision: 2, doc }).status, 400);
});

test('a plain save or restore cannot replace a book or add a version', () => {
  const ask = caller('author');
  const { id } = ask('POST', '', { doc }).body;
  const path = '/' + id;
  const book = bookDoc([{ id: 'a', level: 1, title: 'Start', content: edited.content }]);
  assert.equal(ask('PUT', path, { revision: 1, doc: book, keepPrevious: true }).status, 200);
  const list = () => ask('GET', path + '/versions').body.versions;
  const [plain] = list();
  const restore = path + '/versions/' + plain.id + '/restore';
  assert.equal(ask('PUT', path, { revision: 2, doc }).body.error.code, 'validation_failed');
  assert.equal(ask('POST', restore, { revision: 2 }).body.error.code, 'validation_failed');
  assert.deepEqual(ask('GET', path).body, { id, revision: 2, doc: book });
  assert.deepEqual(list(), [plain]);
});
