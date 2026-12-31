import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { Readable } from 'node:stream';
import { test } from 'node:test';
import { answerCatalog, catalogMenu } from '../../mock-api/catalog.ts';
import { COURSES } from '../../mock-api/courses-data.ts';

async function list(enabled) {
  const body = JSON.stringify({ enabled, was: !enabled });
  const req = Readable.from([Buffer.from(body)]);
  req.headers = { authorization: 'Bearer admin~catalog' };
  req.method = 'PUT';
  const res = { writeHead: (status) => assert.equal(status, 200), end() {} };
  await answerCatalog(req, res, { pathname: `/courses/${COURSES.link}/catalog` });
}

test('the menu follows the courses listed by this learner’s admin', async () => {
  const learner = 'new-learner~catalog';
  assert.deepEqual(catalogMenu(learner), {});
  await list(true);
  assert.deepEqual(catalogMenu(learner), { hasCatalog: true });
  assert.deepEqual(catalogMenu('new-learner~other'), {});
  await list(false);
  assert.deepEqual(catalogMenu(learner), {});
});
