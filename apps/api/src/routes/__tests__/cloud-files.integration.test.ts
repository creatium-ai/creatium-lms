import { randomBytes } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  startFakeGoogle,
  startFakeMicrosoft,
  type FakeGoogle,
  type FakeMicrosoft,
} from '@open-lms/connectors/testing';
import { LessonFile } from '@open-lms/contracts';
import { removeLateSignIns, schema } from '@open-lms/db';
import { openWorld, type Actor, type World } from '../../__tests__/world.js';
import { docx, pdf, PDF_TYPE, WORD_TYPE } from '../../lesson-files/__tests__/file-bytes.js';
import { secretBox } from '../../modules/connectors/secret-box.js';
import { memoryMediaStore } from '../../storage/memory-multipart.js';

const PATH = '/cloud-files';
const MAX_BYTES = 50_000;
const { connectorApps, connectorConnections, connectorSignIns, lessonFiles } = schema;

const store = memoryMediaStore();
const box = secretBox(randomBytes(32));
let w: World;
let google: FakeGoogle;
let microsoft: FakeMicrosoft;
let author: Actor;

beforeAll(async () => {
  const personal = { returnUrl: 'https://lms.example.test/connections/return', providers: [] };
  w = await openWorld({
    media: store,
    lessonFileMaxBytes: MAX_BYTES,
    connectors: { box, personal },
  });
  author = await w.actor(['author']);
});
afterAll(() => w.close());

beforeEach(async () => {
  google = await startFakeGoogle();
  microsoft = await startFakeMicrosoft();
  google.picks.set('p1', { name: 'Price/list.pdf', bytes: pdf() });
  microsoft.items.set('ada', [
    { id: 'A!1', name: 'Calls' },
    { id: 'A!2', name: 'Plan.docx', mimeType: WORD_TYPE, bytes: docx() },
    { id: 'A!3', name: 'Huge.pdf', mimeType: PDF_TYPE, size: MAX_BYTES + 1, in: 'A!1' },
  ]);
  await w.db.delete(connectorSignIns);
  await w.db.delete(connectorApps);
  await saveApp('google_drive', google.app);
  await saveApp('onedrive', microsoft.app);
  return async () => {
    // The last one first: each puts back the `fetch` it found.
    await microsoft.close();
    await google.close();
  };
});

async function saveApp(provider: string, app: { clientId: string; clientSecret: string }) {
  const organisationId = w.org;
  const sealed = box.seal(app.clientSecret, { organisationId, provider, use: 'app' });
  const values = { organisationId, provider, clientId: app.clientId, ...sealed };
  await w.db.insert(connectorApps).values(values);
}

const post = (path: string, body?: object, as = author) => as.call('post', `${PATH}/${path}`, body);
const urlFor = async (provider: string, as = author): Promise<string> => {
  const res = await post(`${provider}/sign-in`, undefined, as);
  expect(res.status).toBe(200);
  return (res.body as { url: string }).url;
};
async function ticketFor(fake: FakeGoogle | FakeMicrosoft, provider: string) {
  const res = await post('open', fake.approve(await urlFor(provider), 'ada'));
  expect(res.status).toBe(200);
  return (res.body as { ticket: string }).ticket;
}
const whyOf = (res: { body: unknown }) => {
  const { error } = res.body as { error: { code: string; details?: { path: string }[] } };
  return error.details?.[0]?.path ?? error.code;
};
const kept = () => w.db.$count(lessonFiles);

describe('where files can be copied from', () => {
  it('is what the company has set up, for the people who make courses', async () => {
    const res = await author.call('get', PATH);
    expect(res.body).toEqual({
      items: [
        { provider: 'google_drive', name: 'Google Drive', listed: false },
        { provider: 'onedrive', name: 'OneDrive', listed: true },
      ],
    });
    await w.db.delete(connectorApps).where(eq(connectorApps.provider, 'onedrive'));
    expect((await author.call('get', PATH)).body.items).toHaveLength(1);
    expect((await post('onedrive/sign-in')).status).toBe(404);

    const learner = await w.actor([]);
    expect((await learner.call('get', PATH)).status).toBe(403);
    expect((await post('google_drive/sign-in', undefined, learner)).status).toBe(403);
    const stranger = await w.actor(['author'], w.otherOrg);
    expect((await stranger.call('get', PATH)).body.items).toEqual([]);
  });
});

describe('a file from Google Drive', () => {
  it('is copied once, with its type told from its bytes, and nothing of the sign-in stays', async () => {
    const ticket = await ticketFor(google, 'google_drive');
    const res = await post('copy', { ticket, fileId: 'p1' });
    expect(res.status).toBe(201);
    expect(LessonFile.parse(res.body)).toMatchObject({
      fileName: 'Price-list.pdf',
      byteSize: pdf().length,
      contentType: PDF_TYPE,
    });
    expect(await w.db.$count(connectorSignIns)).toBe(0);
    expect(await w.db.$count(connectorConnections)).toBe(0);
    expect(whyOf(await post('copy', { ticket, fileId: 'p1' }))).toBe('sign_in_over');
  });

  it('never has its token in an answer, a row or a log line', async () => {
    const ticket = await ticketFor(google, 'google_drive');
    const rows = await w.db.select().from(connectorSignIns);
    expect(rows).toHaveLength(1);
    await post('copy', { ticket, fileId: 'p1' });
    const seen = JSON.stringify([rows, w.logLines()]);
    expect(seen).not.toContain('read-ada');
    expect(seen).not.toContain(ticket);
  });

  it.each([
    ['not_a_lesson', { name: 'a.pdf', bytes: Buffer.from('plain text') }, 'unsupported_file'],
    ['too_large', { name: 'a.pdf', bytes: pdf(), size: MAX_BYTES + 1 }, 'payload_too_large'],
    ['short', { name: 'a.pdf', bytes: pdf(), size: pdf().length + 5 }, 'provider_unavailable'],
    ['long', { name: 'a.pdf', bytes: pdf(), size: pdf().length - 5 }, 'provider_unavailable'],
    ['trashed', { name: 'a.pdf', bytes: pdf(), trashed: true }, 'file_not_there'],
  ])('is refused when it is %s, and nothing is kept', async (id, pick, why) => {
    google.picks.set(id, pick);
    const before = [await kept(), store.keys().length];
    const ticket = await ticketFor(google, 'google_drive');
    expect(whyOf(await post('copy', { ticket, fileId: id }))).toBe(why);
    expect([await kept(), store.keys().length]).toEqual(before);
  });

  it('is a PDF when it was written in Google’s own editor', async () => {
    const mimeType = 'application/vnd.google-apps.presentation';
    google.picks.set('slides', { name: 'Welcome', bytes: pdf(), mimeType });
    const ticket = await ticketFor(google, 'google_drive');
    const res = await post('copy', { ticket, fileId: 'slides' });
    expect(res.body).toMatchObject({
      fileName: 'Welcome.pdf',
      byteSize: pdf().length,
      contentType: PDF_TYPE,
    });
  });

  it('belongs to the person who signed in, with the app it began with', async () => {
    const other = await w.actor(['author']);
    const back = google.approve(await urlFor('google_drive'), 'ada');
    expect(whyOf(await post('open', back, other))).toBe('sign_in_over');
    const opened = await post('open', back);
    const { ticket } = opened.body as { ticket: string };
    expect(whyOf(await post('copy', { ticket, fileId: 'p1' }, other))).toBe('sign_in_over');
    // The state of a sign-in is no ticket, and works once.
    expect(whyOf(await post('open', back))).toBe('sign_in_over');
    await w.db.update(connectorApps).set({ clientId: 'another' });
    expect(whyOf(await post('copy', { ticket, fileId: 'p1' }))).toBe('sign_in_over');
  });

  it('says when it was not allowed', async () => {
    const back = google.approve(await urlFor('google_drive'), 'ada', 'openid');
    expect(whyOf(await post('open', back))).toBe('access_not_given');
  });

  it('needs the person to still make courses', async () => {
    const leaving = await w.actor(['author']);
    const back = google.approve(await urlFor('google_drive', leaving), 'ada');
    const { ticket } = (await post('open', back, leaving)).body as { ticket: string };
    await w.db.delete(schema.roleAssignments).where(eq(schema.roleAssignments.userId, leaving.id));
    expect((await post('copy', { ticket, fileId: 'p1' }, leaving)).status).toBe(403);
  });

  it('is one copy for each pick, also when two are asked for at once', async () => {
    const before = await kept();
    const ticket = await ticketFor(google, 'google_drive');
    const both = await Promise.all([1, 2].map(() => post('copy', { ticket, fileId: 'p1' })));
    expect(both.map(({ status }) => status).sort()).toEqual([201, 409]);
    expect(await kept()).toBe(before + 1);
  });

  it('has nothing left to clean up by the time its provider is asked', async () => {
    const ticket = await ticketFor(google, 'google_drive');
    const left: Promise<number>[] = [];
    google.closed = () => {
      left.push(w.db.$count(connectorSignIns));
      return false;
    };
    expect((await post('copy', { ticket, fileId: 'p1' })).status).toBe(201);
    expect(new Set(await Promise.all(left))).toEqual(new Set([0]));
  });

  it('leaves nothing of the sign-in after a copy that failed', async () => {
    const ticket = await ticketFor(google, 'google_drive');
    google.fail = { status: 500 };
    expect(whyOf(await post('copy', { ticket, fileId: 'p1' }))).toBe('provider_unavailable');
    expect(await w.db.$count(connectorSignIns)).toBe(0);
  });

  it('is forgotten when the person leaves it, and by nobody else', async () => {
    const other = await w.actor(['author']);
    const ticket = await ticketFor(google, 'google_drive');
    expect((await post('close', { ticket }, other)).status).toBe(204);
    expect(await w.db.$count(connectorSignIns)).toBe(1);
    expect((await post('close', { ticket })).status).toBe(204);
    expect(await w.db.$count(connectorSignIns)).toBe(0);
    expect(whyOf(await post('copy', { ticket, fileId: 'p1' }))).toBe('sign_in_over');
    // Before there is a ticket, the state stands for it.
    const back = google.approve(await urlFor('google_drive'), 'ada');
    await post('close', { ticket: back.state });
    expect(whyOf(await post('open', back))).toBe('sign_in_over');
  });

  it('is forgotten when its time is over', async () => {
    const ticket = await ticketFor(google, 'google_drive');
    await w.db.update(connectorSignIns).set({ expiresAt: new Date(0) });
    expect(whyOf(await post('copy', { ticket, fileId: 'p1' }))).toBe('sign_in_over');
    await removeLateSignIns(w.db);
    expect(await w.db.$count(connectorSignIns)).toBe(0);
  });
});

describe('a file from OneDrive', () => {
  it('is found in the folders, and copied', async () => {
    const ticket = await ticketFor(microsoft, 'onedrive');
    const top = await post('list', { ticket });
    expect(top.body).toEqual({
      items: [
        { id: 'A!1', name: 'Calls', kind: 'folder', byteSize: null, fits: true },
        { id: 'A!2', name: 'Plan.docx', kind: 'file', byteSize: docx().length, fits: true },
      ],
      next: null,
    });
    const inside = await post('list', { ticket, folderId: 'A!1' });
    expect(inside.body.items).toMatchObject([{ name: 'Huge.pdf', fits: false }]);
    const before = await kept();
    const copy = async (fileId: string) =>
      post('copy', { ticket: await ticketFor(microsoft, 'onedrive'), fileId });
    expect(whyOf(await copy('A!3'))).toBe('payload_too_large');
    expect(whyOf(await copy('A!1'))).toBe('file_not_there');
    expect(await kept()).toBe(before);
    const res = await copy('A!2');
    expect(res.body).toMatchObject({ fileName: 'Plan.docx', contentType: WORD_TYPE });
  });
});
