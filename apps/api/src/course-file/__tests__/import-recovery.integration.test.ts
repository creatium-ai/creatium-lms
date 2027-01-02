import { randomUUID } from 'node:crypto';
import { ImportedCourse } from '@open-lms/contracts';
import { schema } from '@open-lms/db';
import { openTestDb, seedOrganisation, type OpenTestDb } from '@open-lms/db/testing';
import { eq } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { localRequest } from '../../__tests__/local-request.js';
import { loggedApp } from '../../__tests__/logged-app.js';
import { seedPrincipal } from '../../__tests__/people.js';
import { signedInAs } from '../../__tests__/test-app.js';
import { SETTINGS } from '../../scorm/__tests__/player-world.js';
import { validEntries } from '../../scorm/package/__tests__/packages.js';
import { buildZip, type ZipEntrySpec } from '../../scorm/package/__tests__/zip-builder.js';
import { memoryMediaStore } from '../../storage/memory-multipart.js';
import { mp4 } from '../../videos/probe/__tests__/media-bytes.js';
import { HEADER } from '../version.js';
import { VTT } from './course-world.js';

const course = {
  ...HEADER,
  title: 'Navigation',
  description: null,
  category: null,
  objectives: [],
  inOrder: false,
  modules: null,
  content: null,
  cover: null,
};
const zip = (changes: object, files: ZipEntrySpec[] = []) =>
  buildZip([{ name: 'course.json', data: JSON.stringify({ ...course, ...changes }) }, ...files]);
const lesson = { kind: 'scorm', package: 'packages/1', launch: 'index.html' };
const packaged = () =>
  zip(
    { content: lesson },
    validEntries().map((entry) => ({
      ...entry,
      name: `packages/1/${entry.name}`,
    })),
  );
const film = (captions: string, data = mp4()) => {
  const file = 'videos/1.en.vtt';
  const content = {
    kind: 'video-file',
    name: 'Map.mp4',
    file: 'videos/1.mp4',
    completionPercent: 75,
    captions: [{ language: 'en', file }],
  };
  return zip({ content }, [
    { name: content.file, data },
    { name: file, data: captions },
  ]);
};

let t: OpenTestDb;
let org: string;
let media: ReturnType<typeof memoryMediaStore>;
let server: ReturnType<typeof loggedApp>;

beforeAll(async () => {
  t = await openTestDb();
});
beforeEach(async () => {
  org = await seedOrganisation(t.db);
  const authenticate = signedInAs(await seedPrincipal(t, org, 'author'));
  media = memoryMediaStore();
  server = loggedApp({
    db: t.db,
    authenticate,
    media,
    scorm: { store: media, settings: SETTINGS },
  });
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});
afterAll(() => t.close());

const send = (bytes: Buffer, key = randomUUID()) =>
  localRequest(server.app, 'post', `/courses/import?key=${key}`, bytes, {
    'content-type': 'application/zip',
  });
const drafts = () => t.db.$count(schema.courses, eq(schema.courses.organisationId, org));

it('keeps the chosen cover photo when a draft has no uploaded picture', async () => {
  const reply = await send(zip({ cover: { photo: 'desk-forest' } }));
  expect(ImportedCourse.parse(reply.body).course).toMatchObject({
    coverPhoto: 'desk-forest',
    thumbnailUrl: null,
    coverVersion: null,
  });
});

it('keeps an external cover address including the query that selects the image', async () => {
  const address = 'https://example.test/cover?image=12&size=large';
  const reply = await send(zip({ cover: { address } }));
  expect(ImportedCourse.parse(reply.body).course).toMatchObject({
    thumbnailUrl: address,
    coverPhoto: null,
    coverVersion: null,
  });
});

it('checks the archive again on a retry and preserves the original draft on refusal', async () => {
  const key = randomUUID();
  const original = packaged();
  const first = await send(original, key);
  expect(first.status).toBe(201);
  const kept = media.keys();
  expect(await send(zip({ content: lesson }), key)).toMatchObject({
    status: 422,
    body: { error: { code: 'package_refused' } },
  });
  expect(media.keys()).toEqual(kept);
  expect((await send(original, key)).body).toEqual(first.body);
  expect(await drafts()).toBe(1);
});

it('counts caption bytes after conversion against the space available for the video', async () => {
  vi.stubEnv('COMPANY_MAX_STORAGE_MB', '1');
  const expanded = film(VTT.replace('Hello', '&'.repeat(240_000)));
  expect(await send(expanded)).toMatchObject({
    status: 409,
    body: { error: { code: 'company_storage_limit' } },
  });
  expect(media.keys()).toEqual([]);
  expect(await drafts()).toBe(0);
  expect((await send(film(VTT))).status).toBe(201);
});

it('lets an author retry when temporary files expired during the import', async () => {
  const key = randomUUID();
  const { put } = media;
  vi.spyOn(media, 'put').mockImplementationOnce(async (...args) => {
    await put(...args);
    await t.db
      .delete(schema.packageLeftovers)
      .where(eq(schema.packageLeftovers.organisationId, org));
  });
  expect(await send(packaged(), key)).toMatchObject({
    status: 503,
    body: { error: { code: 'storage_unavailable' } },
  });
  expect(media.keys()).toEqual([]);
  expect(await drafts()).toBe(0);
  expect((await send(packaged(), key)).status).toBe(201);
  expect(await drafts()).toBe(1);
});

it('reports a damaged video even if cleanup fails and identifies the leftover for removal', async () => {
  vi.spyOn(media, 'deletePrefix').mockRejectedValueOnce(new Error('storage busy'));
  expect(await send(film(VTT, Buffer.from('broken')))).toMatchObject({
    status: 422,
    body: { error: { details: [{ path: 'videos/1.mp4' }] } },
  });
  expect(await drafts()).toBe(0);
  expect(media.keys()).toHaveLength(1);
  expect(server.lines()).toContainEqual(
    expect.objectContaining({
      msg: 'files of a course not removed yet',
      storagePrefix: media.keys()[0],
    }),
  );
});
