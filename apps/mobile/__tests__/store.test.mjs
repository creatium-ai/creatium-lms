import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { createVerify, generateKeyPairSync } from 'node:crypto';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { URLSearchParams } from 'node:url';
import { saveDraft } from '../store/google.mjs';
import { connect, readKey } from '../store/google-client.mjs';
import { readPage } from '../store/page.mjs';

const APP = 'org.example.harbor';
const { privateKey, publicKey } = generateKeyPairSync('rsa', {
  modulusLength: 2048,
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  publicKeyEncoding: { type: 'spki', format: 'pem' },
});
const KEY = { client_email: 'publisher@harbor.example', private_key: privateKey };
const HOLD = 'changesNotSentForReview=true';
const PAGE = {
  language: 'en-US',
  title: 'Harbor Learning',
  short: 'Courses for the crew.',
  full: 'Take your courses anywhere.',
  email: 'help@harbor.example',
  pictures: { phoneScreenshots: [Buffer.from('one'), Buffer.from('two')] },
};

/** A pretend Google Play. `answers` replaces what it says to the calls that match. */
async function pretend(t, { tracks = [], refuse } = {}) {
  const calls = [];
  const server = createServer(async (request, response) => {
    const parts = [];
    for await (const part of request) {
      parts.push(part);
    }
    const body = Buffer.concat(parts).toString();
    const path = request.url.replace(`/androidpublisher/v3/applications/${APP}`, '');
    calls.push({ call: `${request.method} ${path}`, body, headers: request.headers });
    const problem = refuse?.(request.method, path);
    response.statusCode = problem ? 400 : 200;
    const says = () => {
      if (problem) {
        return { error: { message: problem } };
      }
      if (path === '/token') {
        return { access_token: 'pretend-token' };
      }
      return { id: '7', tracks, versionCode: 29700001 };
    };
    response.end(JSON.stringify(says()));
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => server.close());
  const home = `http://127.0.0.1:${server.address().port}`;
  const google = await connect({ key: KEY, appId: APP, at: { token: `${home}/token`, api: home } });
  return { google, calls, made: () => calls.map(({ call }) => call) };
}

const draft = (google, over) =>
  saveDraft(google, { bundle: Buffer.from('app'), name: '1.2.0', ...over });
const live = [
  {
    track: 'production',
    releases: [{ status: 'completed', versionCodes: ['5'] }, { status: 'draft' }],
  },
];
const noHold = (_, path) =>
  path.includes(HOLD) && 'The query parameter changesNotSentForReview must not be set.';

test('signs in with the key of the company, made out to Google only', async (t) => {
  const { calls } = await pretend(t);
  const [head, claims, signature] = new URLSearchParams(calls[0].body).get('assertion').split('.');
  const check = createVerify('RSA-SHA256').update(`${head}.${claims}`);
  assert.ok(check.verify(publicKey, signature, 'base64url'));
  const said = JSON.parse(Buffer.from(claims, 'base64url'));
  assert.equal(said.aud, 'https://oauth2.googleapis.com/token');
  assert.equal(said.iss, KEY.client_email);
  assert.equal(said.exp - said.iat, 3600);
});

test('saves the build and the page as a draft that is not sent for review', async (t) => {
  const { google, calls, made } = await pretend(t);
  assert.equal(await draft(google, { page: PAGE }), 29700001);
  assert.deepEqual(made().slice(1), [
    'POST /edits',
    'GET /edits/7/tracks',
    'POST /upload/edits/7/bundles?uploadType=media',
    'PUT /edits/7/listings/en-US',
    'PATCH /edits/7/details',
    'DELETE /edits/7/listings/en-US/phoneScreenshots',
    'POST /upload/edits/7/listings/en-US/phoneScreenshots?uploadType=media',
    'POST /upload/edits/7/listings/en-US/phoneScreenshots?uploadType=media',
    'PUT /edits/7/tracks/production',
    `POST /edits/7:commit?changesInReviewBehavior=ERROR_IF_IN_REVIEW&${HOLD}`,
  ]);
  const { releases } = JSON.parse(calls.at(-2).body);
  assert.deepEqual(releases, [{ name: '1.2.0', status: 'draft', versionCodes: ['29700001'] }]);
  assert.equal(calls[1].headers.authorization, 'Bearer pretend-token');
});

test('keeps the version people have, and replaces an older draft', async (t) => {
  const { google, calls } = await pretend(t, { tracks: live });
  await draft(google);
  const { releases } = JSON.parse(calls.at(-2).body);
  assert.deepEqual(
    releases.map(({ status }) => status),
    ['draft', 'completed'],
  );
});

test('an app nobody has yet is saved without the hold when Google does not take it', async (t) => {
  const { google, made } = await pretend(t, { refuse: noHold });
  await draft(google);
  assert.equal(made().at(-1), 'POST /edits/7:commit?changesInReviewBehavior=ERROR_IF_IN_REVIEW');
});

test('an app people have is never sent for review by surprise', async (t) => {
  const { google, made } = await pretend(t, { tracks: live, refuse: noHold });
  await assert.rejects(draft(google), /nothing was saved/);
  assert.equal(made().filter((call) => call.includes(':commit')).length, 1);
  assert.equal(made().at(-1), 'DELETE /edits/7');
});

test('a refused upload says why, saves nothing and never shows the key', async (t) => {
  const refuse = (_, path) => path.includes('/bundles') && 'Version code 5 has already been used.';
  const { google, made } = await pretend(t, { refuse });
  await assert.rejects(draft(google), ({ message }) => {
    assert.match(message, /400: Version code 5/);
    assert.ok(!message.includes('pretend-token'));
    return true;
  });
  assert.ok(!made().some((call) => call.includes(':commit')));
});

test('a key that is not one is refused without repeating it', () => {
  assert.throws(
    () => readKey('not a key'),
    ({ message }) => !message.includes('not a key'),
  );
});

test('reads the page from its folder, with the pictures in order', () => {
  const folder = mkdtempSync(join(tmpdir(), 'store-page-'));
  assert.equal(readPage(folder), null);
  const write = (over) =>
    writeFileSync(join(folder, 'page.json'), JSON.stringify({ ...PAGE, ...over }));
  for (const name of ['phone-10.png', 'phone-2.png', 'notes.txt', 'icon.png']) {
    writeFileSync(join(folder, name), name);
  }
  write();
  const { pictures } = readPage(folder);
  assert.deepEqual(pictures.phoneScreenshots.map(String), ['phone-2.png', 'phone-10.png']);
  assert.deepEqual(Object.keys(pictures), ['icon', 'phoneScreenshots']);
  write({ title: 'x'.repeat(31) });
  assert.throws(() => readPage(folder), /"title".*30/);
  write({ email: '' });
  assert.throws(() => readPage(folder), /no "email"/);
});
