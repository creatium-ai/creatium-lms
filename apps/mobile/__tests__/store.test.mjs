import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { createVerify, generateKeyPairSync } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { URL, URLSearchParams } from 'node:url';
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

/** Keep every request in memory, including sign-in. */
async function pretend(t, { tracks = [], trackBody, pages = { listings: [] }, refuse } = {}) {
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (url, { method, body, headers }) => {
    const { origin, pathname, search } = new URL(url);
    const path = pathname.replace(`/androidpublisher/v3/applications/${APP}`, '') + search;
    calls.push({ origin, call: `${method} ${path}`, body: body?.toString(), headers });
    const problem = refuse?.(method, path);
    if (problem) {
      return globalThis.Response.json({ error: { message: problem } }, { status: 400 });
    }
    if (path === '/token') {
      return globalThis.Response.json({ access_token: 'pretend-token' });
    }
    if (path.endsWith('/tracks') && trackBody !== undefined) {
      return new globalThis.Response(trackBody);
    }
    if (path.endsWith('/listings')) {
      return globalThis.Response.json(pages);
    }
    return globalThis.Response.json({ id: '7', tracks, versionCode: 29700001 });
  });
  const google = await connect({ key: KEY, appId: APP });
  return { google, calls, made: () => calls.map(({ call }) => call) };
}

const next = { name: '1.2.0', status: 'draft', versionCodes: ['29700001'] };
const draft = (google, over) =>
  saveDraft(google, { bundle: Buffer.from('app'), name: next.name, ...over });
const current = { name: '1.1.0', status: 'completed', versionCodes: ['5', '8'] };
const live = [
  { track: 'production', releases: [current, { status: 'draft', versionCodes: ['9'] }] },
];
const details = (calls) =>
  JSON.parse(calls.find(({ call }) => call === 'PATCH /edits/7/details').body);
const noHold = (_, path) =>
  path.includes(HOLD) && 'The query parameter changesNotSentForReview must not be set.';

test('signs in with the key of the company, made out to Google only', async (t) => {
  const { calls } = await pretend(t);
  assert.equal(calls[0].origin + calls[0].call.slice(5), 'https://oauth2.googleapis.com/token');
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
    'GET /edits/7/listings',
    'PUT /edits/7/listings/en-US',
    'PATCH /edits/7/details',
    'DELETE /edits/7/listings/en-US/phoneScreenshots',
    'POST /upload/edits/7/listings/en-US/phoneScreenshots?uploadType=media',
    'POST /upload/edits/7/listings/en-US/phoneScreenshots?uploadType=media',
    'PUT /edits/7/tracks/production',
    `POST /edits/7:commit?changesInReviewBehavior=ERROR_IF_IN_REVIEW&${HOLD}`,
  ]);
  const { releases } = JSON.parse(calls.at(-2).body);
  assert.deepEqual(releases, [next]);
  assert.deepEqual(details(calls), { contactEmail: PAGE.email });
  assert.equal(calls[1].headers.authorization, 'Bearer pretend-token');
});

const listKind = 'androidpublisher#tracksListResponse';

test('a bad track list stops the upload and discards the edit', async (t) => {
  const track = { track: 'internal' };
  const releaseList = (releases) => [{ ...track, releases }];
  const bad = [null, [{}], [track, track], releaseList({}), releaseList([{}])];
  const replies = bad.map((tracks) => JSON.stringify({ tracks }));
  const invalidJson = [null, '{'];
  const unlisted = JSON.stringify({ kind: listKind, tracks: null });
  for (const trackBody of [...invalidJson, '{}', 'null', '[]', unlisted, ...replies]) {
    const { google, made } = await pretend(t, { trackBody, refuse: noHold });
    await assert.rejects(draft(google), invalidJson.includes(trackBody) ? /JSON/ : /track/);
    assert.deepEqual(made().slice(1), ['POST /edits', 'GET /edits/7/tracks', 'DELETE /edits/7']);
  }
});

test('a new app, whose empty track list Google leaves out, is saved', async (t) => {
  const trackBody = JSON.stringify({ kind: listKind });
  const { google, made } = await pretend(t, { trackBody });
  await draft(google);
  assert.match(made().at(-1), /^POST .*:commit/);
});

test('keeps the version people have, and replaces an older draft', async (t) => {
  const { google, calls } = await pretend(t, { tracks: live });
  await draft(google);
  const { releases } = JSON.parse(calls.at(-2).body);
  assert.deepEqual(releases, [next, current]);
});

test('the new draft keeps the notes and the update priority somebody chose for the old one', async (t) => {
  const releaseNotes = [{ language: 'en-US', text: 'Lessons open faster.' }];
  const chosen = { releaseNotes, inAppUpdatePriority: 4 };
  const old = { status: 'draft', versionCodes: ['9'], ...chosen };
  const { google, calls } = await pretend(t, {
    tracks: [{ track: 'production', releases: [current, old] }],
  });
  await draft(google);
  const { releases } = JSON.parse(calls.at(-2).body);
  assert.deepEqual(releases, [{ ...next, ...chosen }, current]);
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

function pageFolder(t) {
  const folder = mkdtempSync(join(tmpdir(), 'store-page-'));
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  return folder;
}

function writePage(folder, over) {
  writeFileSync(join(folder, 'page.json'), JSON.stringify({ ...PAGE, ...over }));
}

test('a configured store folder must contain page.json', (t) => {
  const folder = pageFolder(t);
  assert.throws(() => readPage(folder), /page\.json/);
  assert.throws(() => readPage(join(folder, 'typo')), /page\.json/);
});

test('an omitted listing language leaves the app default alone', async (t) => {
  const folder = pageFolder(t);
  writePage(folder, { language: undefined });
  const { google, calls, made } = await pretend(t);
  await draft(google, { page: readPage(folder) });
  assert.ok(made().includes('PUT /edits/7/listings/en-US'));
  assert.deepEqual(details(calls), { contactEmail: PAGE.email });
});

test('new words keep the video of that language', async (t) => {
  const video = 'https://www.youtube.com/watch?v=harbor';
  const listings = [
    { language: 'de-DE', video: 'https://www.youtube.com/watch?v=hafen' },
    { language: PAGE.language, title: 'Old name', video },
  ];
  const { google, calls } = await pretend(t, { pages: { listings } });
  await draft(google, { page: PAGE });
  const sent = JSON.parse(calls.find(({ call }) => call === 'PUT /edits/7/listings/en-US').body);
  assert.equal(sent.video, video);
  assert.equal(sent.title, PAGE.title);
});

test('an app without a store page has no video, and an odd answer stops the upload', async (t) => {
  const kind = 'androidpublisher#listingsListResponse';
  const fresh = await pretend(t, { pages: { kind } });
  await draft(fresh.google, { page: PAGE });
  const put = fresh.calls.find(({ call }) => call.startsWith('PUT /edits/7/listings/'));
  assert.equal('video' in JSON.parse(put.body), false);
  for (const pages of [{}, { kind, listings: null }]) {
    const { google, made } = await pretend(t, { pages });
    await assert.rejects(draft(google, { page: PAGE }), /invalid list of store pages/);
    assert.ok(!made().some((call) => call.startsWith('PUT') || call.includes(':commit')));
  }
});

test('the company can make the listing language the app default', async (t) => {
  const folder = pageFolder(t);
  writePage(folder, { language: undefined, makeDefault: true });
  assert.throws(() => readPage(folder), /no "language"/);
  writePage(folder, { language: 'es-ES', makeDefault: true });
  const { google, calls } = await pretend(t);
  await draft(google, { page: readPage(folder) });
  assert.deepEqual(details(calls), { contactEmail: PAGE.email, defaultLanguage: 'es-ES' });
});

test('reads the page from its folder, with the pictures in order', (t) => {
  const folder = pageFolder(t);
  for (const name of ['phone-10.png', 'phone-2.png', 'notes.txt', 'icon.png']) {
    writeFileSync(join(folder, name), name);
  }
  writePage(folder);
  const { pictures } = readPage(folder);
  assert.deepEqual(pictures.phoneScreenshots.map(String), ['phone-2.png', 'phone-10.png']);
  assert.deepEqual(Object.keys(pictures), ['icon', 'phoneScreenshots']);
  writePage(folder, { title: 'x'.repeat(31) });
  assert.throws(() => readPage(folder), /"title".*30/);
  writePage(folder, { email: '' });
  assert.throws(() => readPage(folder), /no "email"/);
});
