import { plainPicture } from '../../__tests__/fake-openai.js';
import { eq } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { Brand, ErrorBody, LaunchResponse } from '@open-lms/contracts';
import { schema } from '@open-lms/db';
import {
  MiB,
  openTestDb,
  type OpenTestDb,
  seedCourse,
  seedOrganisation,
  seedModule,
  seedItem,
  seedScormPackage,
  stored,
} from '@open-lms/db/testing';
import { createApp } from '../../app.js';
import { localRequest } from '../../__tests__/local-request.js';
import { seedPrincipal } from '../../__tests__/people.js';
import { signedInAs } from '../../__tests__/test-app.js';
import { createContentApp } from '../../scorm/content/app.js';
import { cmi5Zip } from '../../cmi5/__tests__/cmi5-world.js';
import { packageZip, SETTINGS } from '../../scorm/__tests__/player-world.js';
import { memoryMediaStore } from '../../storage/memory-multipart.js';
import { mp4 } from '../../videos/probe/__tests__/media-bytes.js';

let w: OpenTestDb;
type Actor = Awaited<ReturnType<typeof admin>>;

async function admin() {
  const organisationId = await seedOrganisation(w.db);
  const principal = await seedPrincipal(w, organisationId, 'admin');
  const app = createApp({
    db: w.db,
    authenticate: signedInAs(principal),
    media: store,
    scorm: { store, settings: SETTINGS },
  });
  return {
    id: principal.id,
    organisationId,
    call: (method: string, path: string, body?: object) => localRequest(app, method, path, body),
    upload: (path: string, bytes: Buffer, type = 'application/zip', method = 'put') =>
      localRequest(app, method, path, bytes, { 'content-type': type }),
  };
}
let author: Actor;
let other: Actor;

const store = memoryMediaStore();
beforeAll(async () => {
  w = await openTestDb();
});
beforeEach(async () => {
  vi.stubEnv('COMPANY_MAX_STORAGE_MB', '1');
  author = await admin();
  other = await admin();
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});
afterAll(() => w.close());

const course = (actor: Actor) => seedCourse(w.db, actor.organisationId, { published: false });
const fill = async (actor: Actor, totalBytes = MiB) =>
  seedScormPackage(w.db, actor.organisationId, await course(actor), { totalBytes });
const begin = async (actor: Actor, byteSize: number) =>
  actor.call('post', `/courses/${await course(actor)}/video-uploads`, {
    fileName: 'film.mp4',
    byteSize,
  });

function refused(res: { status: number; body: unknown }) {
  expect(res.status).toBe(409);
  expect(res.body).toMatchObject({
    error: {
      code: 'company_storage_limit',
      limit: 1,
      message: expect.stringMatching(/1 MB.*person who runs/i),
    },
  });
}

describe('one storage limit across upload routes', () => {
  it('reserves video bytes before contacting storage and frees them on cancellation', async () => {
    const opened = await begin(author, MiB);
    const { uploadId } = opened.body as { uploadId: string };
    const started = vi.spyOn(store, 'start');
    refused(await begin(author, 1));
    expect(started).not.toHaveBeenCalled();
    expect((await begin(other, MiB)).status).toBe(201);
    expect((await author.call('delete', `/video-uploads/${uploadId}`)).status).toBe(200);
    expect((await begin(author, MiB)).status).toBe(201);
  });

  it('releases a deleted course’s reservation and refuses more parts for that upload', async () => {
    const bytes = mp4();
    const { uploadId, courseId } = (await begin(author, bytes.length)).body as {
      uploadId: string;
      courseId: string;
    };
    await author.call('delete', `/courses/${courseId}`);
    expect((await begin(author, MiB)).status).toBe(201);
    const part = await author.upload(
      `/video-uploads/${uploadId}/parts/1`,
      bytes,
      'application/octet-stream',
    );
    expect(part.status).toBe(404);
    expect((await begin(other, MiB)).status).toBe(201);
  });

  it('rechecks the reservation before taking a part and when attaching the completed file', async () => {
    const bytes = mp4();
    const { uploadId } = (await begin(author, bytes.length)).body as { uploadId: string };
    vi.stubEnv('COMPANY_MAX_STORAGE_MB', undefined);
    await fill(author);
    vi.stubEnv('COMPANY_MAX_STORAGE_MB', '1');
    const send = () =>
      author.upload(`/video-uploads/${uploadId}/parts/1`, bytes, 'application/octet-stream');
    const part = vi.spyOn(store, 'putPart');
    refused(await send());
    expect(part).not.toHaveBeenCalled();
    vi.stubEnv('COMPANY_MAX_STORAGE_MB', '2');
    expect((await send()).status).toBe(200);
    vi.stubEnv('COMPANY_MAX_STORAGE_MB', '1');
    const finish = () => author.call('post', `/video-uploads/${uploadId}/complete`);
    refused(await finish());
    expect((await begin(other, bytes.length)).status).toBe(201);
    vi.stubEnv('COMPANY_MAX_STORAGE_MB', '2');
    expect((await finish()).status).toBe(200);
  });

  it.each([
    '/admin/brand/logo',
    '/admin/brand/icon?version=none',
    '/admin/brand/background',
    '/admin/brand/sign-in',
    '/admin/brand/admin-home',
    '/admin/ai-coach/picture',
  ])('refuses %s before parsing a body and checks the decoded bytes on save', async (path) => {
    const picture =
      path === '/admin/brand/icon?version=none'
        ? { contentType: 'image/png', data: (await plainPicture(32, 32)).toString('base64') }
        : { contentType: 'image/jpeg', data: Buffer.from([255, 216, 255, 42]).toString('base64') };
    const full = await fill(author);
    refused(await author.call('put', path, {}));
    expect((await other.call('put', path, picture)).status).toBe(200);
    await author.call('delete', `/courses/${full.courseId}`);
    // Still there, so still counted, and the message says so.
    const kept = await author.call('put', path, picture);
    refused(kept);
    expect(ErrorBody.parse(kept.body).error.message).toContain(
      'Deleted courses and lessons count until they are gone for good.',
    );
    const deletion = await stored.deletion(w.db, full.courseId);
    const gone = `/deleted-courses/${full.courseId}?deletion=${deletion}`;
    expect((await author.call('delete', gone)).status).toBe(200);
    await fill(author, MiB - 3);
    refused(await author.call('put', path, picture));
  });

  it('counts an icon once, credits replacements and frees space on reset', async () => {
    const path = '/admin/brand/icon';
    const bytes = await plainPicture(64, 64);
    const picture = { contentType: 'image/png', data: bytes.toString('base64') };
    await fill(author, MiB - bytes.length);
    const first = await author.call('put', path + '?version=none', picture);
    expect(first.status).toBe(200);
    refused(await begin(author, 1));
    const address = (body: unknown) => path + '?version=' + Brand.parse(body).icon!.version;
    const next = await author.call('put', address(first.body), picture);
    expect(next.status).toBe(200);
    expect((await author.call('delete', address(next.body))).status).toBe(200);
    expect((await begin(author, bytes.length)).status).toBe(201);
  });

  it.each(['scorm', 'cmi5'])(
    'checks %s before accepting a zip and before storing its uncompressed files',
    async (kind) => {
      const path = async (actor: Actor) => `/courses/${await course(actor)}/${kind}-package`;
      await fill(author, MiB - 4096);
      const url = await path(author);
      const put = vi.spyOn(store, 'put');
      refused(await author.upload(url, Buffer.alloc(4097)));
      const extra = [{ name: 'video.bin', data: Buffer.alloc(8192) }];
      const bytes = kind === 'scorm' ? packageZip(extra) : cmi5Zip(undefined, extra);
      expect(bytes.length).toBeLessThan(4096);
      refused(await author.upload(url, bytes));
      expect(put).not.toHaveBeenCalled();
      expect((await other.upload(await path(other), bytes)).status).toBe(201);
    },
  );

  it.each(['scorm', 'cmi5'])(
    'applies the limit to module additions and item replacements for %s',
    async (kind) => {
      const bytes = kind === 'scorm' ? packageZip() : cmi5Zip();
      const send = async (actor: Actor) => {
        const { organisationId } = actor;
        const courseId = await seedCourse(w.db, organisationId, {
          published: false,
          kind: null,
          contentUrl: null,
          completionRule: null,
        });
        const module = await seedModule(w.db, { organisationId, courseId });
        const itemId = await seedItem(w.db, module);
        const base = `/courses/${courseId}`;
        return [
          await actor.upload(
            `${base}/modules/${module.id}/${kind}-package`,
            bytes,
            undefined,
            'post',
          ),
          await actor.upload(`${base}/items/${itemId}/${kind}-package`, bytes),
        ];
      };
      await fill(author);
      (await send(author)).forEach(refused);
      expect((await send(other)).map(({ status }) => status)).toEqual([201, 201]);
    },
  );

  it.each(['1', undefined])(
    'rolls back and removes a package if the company closes during upload with limit %s',
    async (limit) => {
      vi.stubEnv('COMPANY_MAX_STORAGE_MB', limit);
      const { put } = store;
      vi.spyOn(store, 'put').mockImplementationOnce(async (...args) => {
        await put(...args);
        await closeCompany(author);
      });
      const result = await author.upload(
        `/courses/${await course(author)}/cmi5-package`,
        cmi5Zip(),
      );
      expect(result).toMatchObject({ status: 403, body: { error: { code: 'company_closed' } } });
      expect(store.keys().filter((key) => key.includes(author.organisationId))).toEqual([]);
      expect(
        (await other.upload(`/courses/${await course(other)}/cmi5-package`, cmi5Zip())).status,
      ).toBe(201);
    },
  );

  it('refuses to return an upload or an accepted part if the operator closes mid-transfer', async () => {
    const bytes = mp4();
    const { start, putPart } = store;
    vi.spyOn(store, 'start').mockImplementationOnce(async (key) => {
      const id = await start(key);
      await closeCompany(author);
      return id;
    });
    const closed = { status: 403, body: { error: { code: 'company_closed' } } };
    expect(await begin(author, bytes.length)).toMatchObject(closed);
    const request = await begin(other, bytes.length);
    expect(request.status).toBe(201);
    const { uploadId } = request.body as { uploadId: string };
    vi.spyOn(store, 'putPart').mockImplementationOnce(async (...args) => {
      const saved = await putPart(...args);
      await closeCompany(other);
      return saved;
    });
    const part = await other.upload(
      `/video-uploads/${uploadId}/parts/1`,
      bytes,
      'application/octet-stream',
    );
    expect(part).toMatchObject(closed);
  });

  it('keeps an in-flight video unattached if the operator closes during completion', async () => {
    vi.stubEnv('COMPANY_MAX_STORAGE_MB', undefined);
    const bytes = mp4();
    const { uploadId } = (await begin(author, bytes.length)).body as { uploadId: string };
    await author.upload(`/video-uploads/${uploadId}/parts/1`, bytes, 'application/octet-stream');
    const { complete } = store;
    vi.spyOn(store, 'complete').mockImplementationOnce(async (...args) => {
      const result = await complete(...args);
      await closeCompany(author);
      return result;
    });
    const response = await author.call('post', `/video-uploads/${uploadId}/complete`);
    expect(response).toMatchObject({ status: 403, body: { error: { code: 'company_closed' } } });
    const [video] = await w.db.select().from(schema.videos).where(eq(schema.videos.id, uploadId));
    expect(video.state).toBe('uploading');
    expect((await begin(other, bytes.length)).status).toBe(201);
  });

  it('removes newly stored files if another upload filled the company first', async () => {
    const url = `/courses/${await course(author)}/scorm-package`;
    const { put } = store;
    vi.spyOn(store, 'put').mockImplementationOnce(async (...args) => {
      await put(...args);
      await fill(author);
    });
    refused(await author.upload(url, packageZip()));
    expect(store.keys().filter((key) => key.includes(author.organisationId))).toEqual([]);
    expect(
      (await other.upload(`/courses/${await course(other)}/scorm-package`, packageZip())).status,
    ).toBe(201);
  });

  it('limits both xAPI document endpoints while allowing another company to save', async () => {
    const own = await documentsOf(author);
    const theirs = await documentsOf(other);
    vi.stubEnv('COMPANY_MAX_STORAGE_MB', undefined);
    await fill(author);
    vi.stubEnv('COMPANY_MAX_STORAGE_MB', '1');
    for (const resource of ['state', 'profile'] as const) {
      refused(await own(resource));
      expect((await theirs(resource)).status).toBe(204);
    }
  });
});

const closeCompany = (actor: Actor) =>
  w.db
    .update(schema.organisations)
    .set({ closedAt: new Date() })
    .where(eq(schema.organisations.id, actor.organisationId));

async function documentsOf(actor: Actor) {
  const content = createContentApp({
    db: w.db,
    store,
    settings: SETTINGS,
    player: { path: '/player.js', source: '' },
    log: () => {},
  });
  const courseId = await course(actor);
  await actor.upload(`/courses/${courseId}/cmi5-package`, cmi5Zip());
  await actor.call('post', `/courses/${courseId}/publish`);
  await w.db
    .insert(schema.enrolments)
    .values({ organisationId: actor.organisationId, userId: actor.id, courseId });
  const launch = await actor.call('post', `/me/courses/${courseId}/launch`);
  const url = new URL(LaunchResponse.parse(launch.body).cmi5!.launchUrl);
  const named = (key: string) => url.searchParams.get(key)!;
  const result = await localRequest(content, 'post', new URL(named('fetch')).pathname);
  const token = (result.body as Record<string, string>)['auth-token'];
  const headers = { authorization: `Basic ${token}`, 'x-experience-api-version': '1.0.3' };
  const agent = named('actor');
  return (resource: 'state' | 'profile') => {
    const path = resource === 'state' ? 'activities/state' : 'agents/profile';
    const query =
      resource === 'state'
        ? new URLSearchParams({
            agent,
            activityId: named('activityId'),
            registration: named('registration'),
            stateId: 'part',
          })
        : new URLSearchParams({ agent, profileId: 'style' });
    return localRequest(content, 'put', `/xapi/${path}?${query}`, { page: 2 }, headers);
  };
}
