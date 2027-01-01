import { createHash } from 'node:crypto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { googleDriveFiles, oneDriveFiles, type CloudFileSource } from '../index.js';
import {
  startFakeGoogle,
  startFakeMicrosoft,
  type FakeAccounts,
  type FakeGoogle,
  type FakeMicrosoft,
} from '../testing.js';

const PDF = 'application/pdf';
const WORD = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const TYPES = [PDF, WORD];
const OWN = 'application/vnd.google-apps.';
const RETURN = 'https://lms.example.test/connections/return';
const verifier = 'v'.repeat(43);
const challenge = createHash('sha256').update(verifier).digest('base64url');
const signal = AbortSignal.timeout(20_000);
const bytes = Buffer.from('%PDF-1.7 a file');

const closing: (() => Promise<void>)[] = [];
afterEach(async () => {
  vi.unstubAllGlobals();
  await Promise.all(closing.splice(0).map((close) => close()));
});

const askUrl = (source: CloudFileSource, fake: FakeAccounts) =>
  source.signInUrl({ clientId: fake.app.clientId, returnUrl: RETURN, state: 's', challenge });
const signIn = (source: CloudFileSource, fake: FakeAccounts, scope?: string) => {
  const { code } = fake.approve(askUrl(source, fake), 'ada', scope);
  return source.finish(fake.app, { code, verifier, returnUrl: RETURN }, signal);
};
const textOf = async (body: Promise<ReadableStream<Uint8Array>>) => new Response(await body).text();

async function google(): Promise<[CloudFileSource, FakeGoogle]> {
  const fake = await startFakeGoogle();
  closing.push(fake.close);
  fake.picks.set('p1', { name: 'Price list.pdf', bytes });
  return [googleDriveFiles(TYPES), fake];
}
async function microsoft(): Promise<[CloudFileSource, FakeMicrosoft]> {
  const fake = await startFakeMicrosoft();
  closing.push(fake.close);
  fake.items.set('ada', [
    { id: 'A!1', name: 'Calls' },
    { id: 'A!2', name: 'Plan.docx', mimeType: WORD, bytes },
    { id: 'A!3', name: 'Photo.png', mimeType: 'image/png', bytes },
    { id: 'A!4', name: 'Price list.pdf', mimeType: PDF, bytes, in: 'A!1' },
  ]);
  return [oneDriveFiles(TYPES), fake];
}

const notThere = () =>
  vi.stubGlobal('fetch', () => Promise.resolve(new Response('{}', { status: 404 })));

it.each([
  ['Google Drive', googleDriveFiles(TYPES)],
  ['OneDrive', oneDriveFiles(TYPES)],
])('a file that is gone from %s is none', async (_name, source) => {
  notThere();
  expect(await source.find('token', 'gone', signal)).toBeUndefined();
});

describe('a file of Google Drive', () => {
  it('asks for picked files only, with the picker and no lasting token', async () => {
    const [source, fake] = await google();
    const asked = new URL(askUrl(source, fake)).searchParams;
    expect(asked.get('scope')).toBe('https://www.googleapis.com/auth/drive.file');
    expect(asked.get('trigger_onepick')).toBe('true');
    expect(asked.get('mimetypes')?.split(',')).toEqual([
      ...TYPES,
      ...['document', 'spreadsheet', 'presentation'].map((kind) => OWN + kind),
    ]);
    expect(asked.has('access_type')).toBe(false);
    expect(source.list).toBeUndefined();
  });

  it('is described, and read', async () => {
    const [source, fake] = await google();
    const token = await signIn(source, fake);
    expect(await source.find(token, 'p1', signal)).toEqual({
      id: 'p1',
      name: 'Price list.pdf',
      byteSize: bytes.length,
    });
    expect(await textOf(source.open(token, 'p1', signal))).toBe(bytes.toString());
  });

  it('is a PDF when it was written in Google’s own editor', async () => {
    const [source, fake] = await google();
    fake.picks.set('doc', { name: 'Notes', bytes, mimeType: `${OWN}document` });
    const token = await signIn(source, fake);
    expect(await source.find(token, 'doc', signal)).toEqual({
      id: 'doc',
      name: 'Notes.pdf',
      byteSize: null,
    });
    expect(await textOf(source.openAsPdf!(token, 'doc', signal))).toBe(bytes.toString());
    const gone = source.openAsPdf!(token, '../about', signal);
    await expect(gone).rejects.toThrow('unavailable');
  });

  it('is none when it is trashed, something without bytes, or no id at all', async () => {
    const [source, fake] = await google();
    fake.picks.set('gone', { name: 'Old.pdf', bytes, trashed: true });
    fake.picks.set('form', { name: 'Questions', bytes, mimeType: `${OWN}form` });
    const token = await signIn(source, fake);
    const asked = fake.requests.length;
    expect(await source.find(token, 'gone', signal)).toBeUndefined();
    expect(await source.find(token, 'form', signal)).toBeUndefined();
    expect(fake.requests).toHaveLength(asked + 2);
    expect(await source.find(token, '../about', signal)).toBeUndefined();
    await expect(source.open(token, '../about', signal)).rejects.toThrow('unavailable');
    expect(fake.requests).toHaveLength(asked + 2);
  });

  it('needs the permission to be given', async () => {
    const [source, fake] = await google();
    await expect(signIn(source, fake, 'openid')).rejects.toThrow('missing_access');
  });
});

describe('a file of OneDrive', () => {
  it('asks to read, and for no lasting token', async () => {
    const [source, fake] = await microsoft();
    expect(new URL(askUrl(source, fake)).searchParams.get('scope')).toBe('Files.Read');
  });

  it('is found in the folders, which show only what can be a lesson', async () => {
    const [source, fake] = await microsoft();
    const token = await signIn(source, fake);
    const first = await source.list!(token, {}, signal);
    expect(first.entries).toEqual([
      { id: 'A!1', name: 'Calls', kind: 'folder', byteSize: null },
      { id: 'A!2', name: 'Plan.docx', kind: 'file', byteSize: bytes.length },
    ]);
    const second = await source.list!(token, { next: first.next }, signal);
    expect(second).toEqual({ entries: [], next: undefined });
    const inside = await source.list!(token, { folderId: 'A!1' }, signal);
    expect(inside.entries.map(({ name }) => name)).toEqual(['Price list.pdf']);
  });

  it('is read from the store, which never sees the token', async () => {
    const [source, fake] = await microsoft();
    const token = await signIn(source, fake);
    // The stand-in's store has nothing for a request that comes with a token.
    expect(await textOf(source.open(token, 'A!2', signal))).toBe(bytes.toString());
  });

  it.each(['https://files.example.test', 'http://example-my.sharepoint.com'])(
    'is not read from %s',
    async (store) => {
      const [source, fake] = await microsoft();
      const token = await signIn(source, fake);
      fake.store = store;
      const asked = fake.requests.length;
      await expect(source.open(token, 'A!2', signal)).rejects.toThrow('unavailable');
      expect(fake.requests).toHaveLength(asked + 1);
    },
  );

  it('is none for a folder, and an id that names another address is never sent', async () => {
    const [source, fake] = await microsoft();
    const token = await signIn(source, fake);
    expect(await source.find(token, 'A!1', signal)).toBeUndefined();
    const asked = fake.requests.length;
    expect(await source.find(token, '..', signal)).toBeUndefined();
    await expect(source.list!(token, { folderId: '../..' }, signal)).rejects.toThrow('unavailable');
    await expect(source.open(token, '..', signal)).rejects.toThrow('unavailable');
    expect(fake.requests).toHaveLength(asked);
  });
});
