import { randomUUID } from 'node:crypto';
import { Readable } from 'node:stream';
import { and, eq } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { countMovedRows, movedTableNames, schema } from '@open-lms/db';
import { openTestDb, seedEveryTable, type OpenTestDb } from '@open-lms/db/testing';
import { loggedApp } from '../../__tests__/logged-app.js';
import { hashOf, newLinkSecret } from '../../invites/link.js';
import { memoryMediaStore } from '../../storage/memory-multipart.js';

const { companyMoves, organisations, videos } = schema;
const VIDEO = Buffer.from('0123456789'.repeat(20));

interface Company {
  id: string;
  key: string;
  video: string;
}

let t: OpenTestDb;
let oak: Company;
let pine: Company;
let world: ReturnType<typeof loggedApp>;
const store = memoryMediaStore();

/** A company with something in every table, paused for a move, and one video in the store. */
async function seedPaused(): Promise<Company> {
  const id = await seedEveryTable(t.db);
  const { value: key, hash: keyHash } = newLinkSecret();
  const at = new Date();
  await t.db.update(organisations).set({ closedAt: at }).where(eq(organisations.id, id));
  await t.db
    .update(companyMoves)
    .set({ keyHash, connectedAt: at, pausedAt: at })
    .where(eq(companyMoves.organisationId, id));
  const [video] = await t.db
    .update(videos)
    .set({ byteSize: VIDEO.length })
    .where(and(eq(videos.organisationId, id), eq(videos.state, 'ready')))
    .returning();
  const { storageKey, contentType } = video;
  await store.put(storageKey, Readable.from([VIDEO]), { length: VIDEO.length, contentType });
  return { id, key, video: video.id };
}

beforeAll(async () => {
  t = await openTestDb();
  oak = await seedPaused();
  pine = await seedPaused();
});
afterAll(() => t.close());
beforeEach(() => {
  vi.stubEnv('MOVE_OUT', 'true');
  world = loggedApp({ db: t.db, media: store });
});
afterEach(() => vi.unstubAllEnvs());

const send = (path: string, body: object) => request(world.app).post(path).send(body);
const fileOf = ({ key, video }: Company, id = video) =>
  send('/move/file', { key, file: { of: 'video', id } })
    .buffer(true)
    .parse((res, done) => {
      const chunks: Buffer[] = [];
      res.on('data', (chunk: Buffer) => chunks.push(chunk));
      res.on('end', () => done(null, Buffer.concat(chunks)));
    });

describe('sending a paused company to its new LMS', () => {
  it('sends the size and every row, and no key in the log', async () => {
    const { key } = oak;
    const size = await send('/move/size', { key });
    expect(size.body.rows).toEqual(await countMovedRows(t.db, oak.id));
    for (const table of movedTableNames()) {
      const page = await send('/move/rows', { key, table, after: null });
      expect(page.status).toBe(200);
      expect(page.body.rows).toHaveLength(size.body.rows[table]);
      expect(JSON.stringify(page.body)).not.toContain(pine.id);
    }
    const files = await send('/move/files', { key, after: null });
    expect(files.body.files).toHaveLength(size.body.files);
    expect(JSON.stringify(world.lines())).not.toContain(key);
  });

  it('sends a file, and the rest of one that broke off', async () => {
    const whole = await fileOf(oak);
    expect(whole.status).toBe(200);
    expect(whole.headers['content-type']).toBe('application/octet-stream');
    expect(VIDEO.equals(whole.body as Buffer)).toBe(true);
    const rest = await fileOf(oak).set('Range', 'bytes=150-');
    expect(rest.status).toBe(206);
    expect(VIDEO.subarray(150).equals(rest.body as Buffer)).toBe(true);
  });

  it('sends an empty file', async () => {
    const [file] = await t.db.select().from(schema.scormPackageFiles);
    const { packageId, pathKey } = file;
    const [{ organisationId }] = await t.db
      .select()
      .from(schema.scormPackages)
      .where(eq(schema.scormPackages.id, packageId));
    await t.db.update(schema.scormPackageFiles).set({ size: 0 });
    const { key } = organisationId === oak.id ? oak : pine;
    const res = await send('/move/file', {
      key,
      file: { of: 'scorm', id: packageId, path: pathKey },
    });
    expect(res.status).toBe(200);
    expect(res.headers['content-length'] ?? '0').toBe('0');
  });

  it('refuses the file of another company, and one that is nowhere', async () => {
    expect((await fileOf(oak, pine.video)).status).toBe(404);
    expect((await fileOf(oak, randomUUID())).status).toBe(404);
  });

  it('says that a file is missing when storage does not have it, or not all of it', async () => {
    const [{ storageKey, contentType }] = await t.db
      .select()
      .from(videos)
      .where(eq(videos.id, oak.video));
    const put = (bytes: Buffer) =>
      store.put(storageKey, Readable.from([bytes]), { length: bytes.length, contentType });
    await store.deletePrefix(storageKey);
    const missing = await fileOf(oak);
    expect(missing.status).toBe(422);
    expect(JSON.parse(String(missing.body)).error.code).toBe('file_missing');
    await put(VIDEO.subarray(1));
    expect((await fileOf(oak)).status).toBe(422);
    await put(VIDEO);
    expect((await fileOf(oak)).status).toBe(200);
  });

  it('refuses a table that stays, and a page that is not one', async () => {
    const { key } = oak;
    for (const wrong of [
      { table: 'company_moves', after: null },
      { table: 'audit_events', after: ['not an id'] },
      { table: 'users', after: ['not an id'] },
      { table: 'users', after: [randomUUID(), randomUUID()] },
    ]) {
      expect((await send('/move/rows', { key, ...wrong })).status).toBe(400);
    }
  });

  it('sends nothing with a wrong key, or once people may work again', async () => {
    const { value: key } = newLinkSecret();
    expect((await send('/move/rows', { key, table: 'users', after: null })).status).toBe(404);
    const open = { closedAt: null };
    await t.db.update(organisations).set(open).where(eq(organisations.id, pine.id));
    const page = { key: pine.key, table: 'users', after: null };
    expect((await send('/move/rows', page)).status).toBe(409);
    expect((await fileOf(pine)).status).toBe(409);
    await t.db
      .update(companyMoves)
      .set({ canceledAt: new Date() })
      .where(eq(companyMoves.keyHash, hashOf(pine.key)));
    expect((await fileOf(pine)).status).toBe(404);
  });
});
