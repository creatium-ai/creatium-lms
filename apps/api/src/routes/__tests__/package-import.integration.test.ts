import {
  openTestDb,
  seedCourse,
  seedModule,
  seedOrganisation,
  type OpenTestDb,
} from '@open-lms/db/testing';
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { localRequest } from '../../__tests__/local-request.js';
import { loggedApp } from '../../__tests__/logged-app.js';
import { seedPrincipal } from '../../__tests__/people.js';
import { signedInAs } from '../../__tests__/test-app.js';
import { packageZip, SETTINGS } from '../../scorm/__tests__/player-world.js';
import { DEFAULT_LIMITS } from '../../scorm/package/limits.js';
import { manifest12 } from '../../scorm/package/__tests__/packages.js';
import { memoryStore } from '../../storage/memory-store.js';

let t: OpenTestDb;
let organisationId: string;
let courseId: string;
let store: ReturnType<typeof memoryStore>;
let server: ReturnType<typeof loggedApp>;

beforeAll(async () => {
  t = await openTestDb();
});
beforeEach(async () => {
  organisationId = await seedOrganisation(t.db);
  const author = await seedPrincipal(t, organisationId, 'author');
  courseId = await seedCourse(t.db, organisationId, {
    published: false,
    kind: null,
    contentUrl: null,
    completionRule: null,
  });
  store = memoryStore();
  server = loggedApp({
    db: t.db,
    authenticate: signedInAs(author),
    scorm: { store, settings: SETTINGS },
  });
});
afterEach(() => vi.restoreAllMocks());
afterAll(() => t.close());

const upload = (bytes: Buffer, length = bytes.length) =>
  localRequest(server.app, 'put', `/courses/${courseId}/scorm-package`, bytes, {
    'content-type': 'application/zip',
    'content-length': String(length),
  });

it('tells an author to reduce an oversized upload even if no zip bytes arrived', async () => {
  const reply = await upload(Buffer.alloc(0), DEFAULT_LIMITS.maxUploadBytes + 1);
  expect(reply).toMatchObject({
    status: 413,
    body: { error: { code: 'payload_too_large', details: [{ path: 'too_large' }] } },
  });
  expect(store.objects.size).toBe(0);
});

it('keeps the course conflict visible and reports which package could not be removed', async () => {
  await seedModule(t.db, { organisationId, courseId });
  vi.spyOn(store, 'deletePrefix').mockRejectedValueOnce(new Error('storage busy'));
  expect(await upload(packageZip())).toMatchObject({
    status: 409,
    body: { error: { code: 'conflict' } },
  });
  const keys = [...store.objects.keys()];
  expect(keys.length).toBeGreaterThan(0);
  const packageId = keys[0].split('/')[3];
  expect(server.lines()).toContainEqual(
    expect.objectContaining({
      msg: 'scorm files left behind',
      courseId,
      packageId,
    }),
  );
});

it('names both missing resources in order and summarizes the first problem', async () => {
  const extra = ['maps', 'charts'].map(
    (name) =>
      `<item identifier="${name}" identifierref="missing-${name}"><title>${name}</title></item>`,
  );
  const xml = manifest12('index.html', extra.join(''));
  expect(await upload(packageZip([], xml))).toMatchObject({
    status: 422,
    body: {
      error: {
        code: 'package_refused',
        message: expect.stringContaining('missing-maps'),
        details: [
          { path: 'manifest_invalid', message: expect.stringContaining('missing-maps') },
          { path: 'manifest_invalid', message: expect.stringContaining('missing-charts') },
        ],
      },
    },
  });
  expect(store.objects.size).toBe(0);
});
