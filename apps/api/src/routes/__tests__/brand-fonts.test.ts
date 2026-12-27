import { readFileSync } from 'node:fs';
import { sql } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { findBrandFont, FONT_LIMIT, movedTableNames, readMovedPage } from '@open-lms/db';
import { openTestDb, seedOrganisation, type OpenTestDb } from '@open-lms/db/testing';
import { auditAbout, seedPrincipal } from '../../__tests__/people.js';
import { asBytes, readZip } from '../../__tests__/read-zip.js';
import { signedInAs, testApp } from '../../__tests__/test-app.js';
import { type Principal } from '../../auth/principal.js';
import { ApiError } from '../../errors.js';
import { registerBrandRoutes } from '../brand.js';
import { registerDataExportRoutes } from '../data-export.js';

const inter = readFileSync(
  new URL('../../../../web/public/assets/site/fonts/inter.woff2', import.meta.url),
);
const table = new URL(
  '../../../../../packages/db/src/brand-fonts/__tests__/table.sql',
  import.meta.url,
);
const base = '/admin/brand/fonts/';
const mine = '/me/brand/fonts/';
let t: OpenTestDb;
let admin: Principal;
let learner: Principal;
let other: Principal;

beforeAll(async () => {
  t = await openTestDb();
  await t.db.execute(sql.raw(readFileSync(table, 'utf8')));
  const org = await seedOrganisation(t.db);
  admin = await seedPrincipal(t, org, 'admin');
  learner = await seedPrincipal(t, org);
  other = await seedPrincipal(t, await seedOrganisation(t.db), 'admin');
});
afterAll(() => t.close());
beforeEach(() => {
  vi.stubEnv('LMS_COMPANY_FONT_LOCAL', 'true');
});
afterEach(() => {
  vi.unstubAllEnvs();
});

function as(who?: Principal) {
  const anonymous = () => Promise.reject(new ApiError('unauthenticated', 'Sign in.'));
  return request(
    testApp((api) => registerBrandRoutes(api, () => t.db), who ? signedInAs(who) : anonymous).app,
  );
}

const put = (who: Principal, slot: number, bytes = inter, query = '?licensed=true') =>
  as(who)
    .put(base + slot + query)
    .type('application/octet-stream')
    .send(bytes);

const remove = (who: Principal, version: string) =>
  as(who)
    .delete(base + '1')
    .query({ version });
const versionOf = (reply: { body: unknown }) =>
  z.strictObject({ version: z.uuid() }).parse(reply.body).version;

describe('private company fonts', () => {
  it('keeps the routes off by default and in production even with the local switch', async () => {
    vi.stubEnv('LMS_COMPANY_FONT_LOCAL', '');
    await put(admin, 1).expect(404);
    vi.stubEnv('LMS_COMPANY_FONT_LOCAL', 'true');
    vi.stubEnv('NODE_ENV', 'production');
    await put(admin, 1).expect(404);
  });
  it('requires sign-in and company management permission before accepting a body', async () => {
    await as()
      .get(mine + '1')
      .expect(401);
    await as()
      .put(base + '1')
      .expect(401);
    await put(learner, 1).expect(403);
    await as(learner)
      .delete(base + '1')
      .expect(403);
    await as(admin).get(mine).expect(404);
    await as(admin)
      .get(mine + '1')
      .expect(404);
  });

  it('requires an explicit license confirmation and refuses foreign company selectors', async () => {
    for (const query of [
      '',
      '?licensed=false',
      '?licensed=true&organisationId=' + other.organisationId,
    ]) {
      await put(admin, 1, inter, query).expect(400);
    }
    expect(await auditAbout(t, admin.organisationId)).toEqual([]);
  });

  it('only serves a checked font to members of the same company', async () => {
    const version = versionOf(await put(admin, 1).expect(200));
    const font = await as(learner)
      .get(mine + '1')
      .set('Sec-Fetch-Site', 'same-origin')
      .buffer(true)
      .expect(200);
    expect(font.headers).toMatchObject({
      'cache-control': 'private, no-store',
      'cross-origin-resource-policy': 'same-origin',
      'x-content-type-options': 'nosniff',
      'content-type': 'font/woff2',
      'content-length': String(inter.length),
      'x-brand-font-version': version,
    });
    expect(font.headers['access-control-allow-origin']).toBeUndefined();
    expect(font.headers['content-disposition']).toBeUndefined();
    const stored = await findBrandFont(t.db, learner.organisationId, 1);
    expect(stored?.bytes.equals(inter)).toBe(true);
    await as(learner)
      .get(mine + '1')
      .set('Sec-Fetch-Site', 'cross-site')
      .expect(403);
    await as(other)
      .get(mine + '1')
      .expect(404);
    await remove(other, version).expect(404);
    expect(await auditAbout(t, admin.organisationId)).toMatchObject([
      {
        actorId: admin.id,
        action: 'brand.font_licensed',
        details: { fontSlot: '1', fontVersion: version },
      },
    ]);
  });

  it('prevents stale removal, removes the exact version and records one removal', async () => {
    const first = versionOf(await put(admin, 1).expect(200));
    const next = versionOf(await put(admin, 1).expect(200));
    expect(first).not.toBe(next);
    await remove(admin, first).expect(404);
    await as(learner)
      .get(mine + '1')
      .expect(200);
    await remove(admin, next).expect(200);
    await remove(admin, next).expect(404);
    expect(await findBrandFont(t.db, admin.organisationId, 1)).toBeUndefined();
    const records = await auditAbout(t, admin.organisationId);
    expect(records.filter(({ action }) => action === 'brand.font_removed')).toMatchObject([
      { actorId: admin.id, details: { fontSlot: '1', fontVersion: next } },
    ]);
  });

  it('keeps licensed files out of company moves and personal ZIPs', async () => {
    const org = await seedOrganisation(t.db);
    const owner = await seedPrincipal(t, org, 'admin');
    const member = await seedPrincipal(t, org);
    await put(owner, 1).expect(200);
    expect((await findBrandFont(t.db, org, 1))?.bytes).toEqual(inter);

    const signature = inter.subarray(0, 24);
    const excludesFile = (text: string) => {
      for (const marker of [
        'wOF2',
        'font/woff2',
        signature.toString('base64'),
        signature.toString('hex'),
      ]) {
        expect(text).not.toContain(marker);
      }
    };
    expect(movedTableNames()).not.toContain('brand_fonts');
    await expect(readMovedPage(t.db, org, 'brand_fonts')).rejects.toThrow('not a table that moves');
    for (const table of movedTableNames()) {
      for (let after: string[] | null | undefined; after !== null;) {
        const page = await readMovedPage(t.db, org, table, after);
        excludesFile(JSON.stringify(page.rows));
        after = page.next;
      }
    }
    for (const who of [owner, member]) {
      const { app } = testApp((api) => registerDataExportRoutes(api, () => t.db), signedInAs(who));
      const response = await request(app)
        .get('/me/data-export')
        .buffer(true)
        .parse(asBytes)
        .expect(200);
      const files = await readZip(response.body as Buffer);
      expect(files['person.json']).toContain(who.email);
      excludesFile(JSON.stringify(files));
    }
  });

  it('refuses a bad file, a ninth slot and an upload above 2 MiB', async () => {
    await put(admin, 0).expect(400);
    await put(admin, 9).expect(400);
    await put(admin, 8, Buffer.from('not a font')).expect(400);
    await put(admin, 8, Buffer.alloc(FONT_LIMIT + 1)).expect(413);
    await as(learner)
      .get(mine + '8')
      .expect(404);
  });

  it('keeps the previous file and its audit history after an invalid replacement', async () => {
    const privateAdmin = await seedPrincipal(t, await seedOrganisation(t.db), 'admin');
    const first = versionOf(await put(privateAdmin, 4).expect(200));
    await put(privateAdmin, 4, Buffer.from('invalid')).expect(400);
    expect((await findBrandFont(t.db, privateAdmin.organisationId, 4))?.version).toBe(first);
    expect(await auditAbout(t, privateAdmin.organisationId)).toHaveLength(1);
  });

  it('stops serving and changing files when a signed-in company closes', async () => {
    const org = await seedOrganisation(t.db);
    const manager = await seedPrincipal(t, org, 'admin');
    const version = versionOf(await put(manager, 1).expect(200));
    await t.db.execute(sql`update organisations set closed_at = now() where id = ${org}`);
    await as(manager)
      .get(mine + '1')
      .expect(404);
    await put(manager, 1).expect(403);
    await remove(manager, version).expect(403);
  });

  it('counts all company fonts against the storage limit without charging for a replacement twice', async () => {
    vi.stubEnv('COMPANY_MAX_STORAGE_MB', '1');
    const big = Buffer.alloc(1024 * 1024);
    inter.copy(big);
    big.writeUInt32BE(big.length, 8);
    big.writeUInt32BE(inter.length, 40);
    big.writeUInt32BE(big.length - inter.length, 44);
    await put(admin, 8, big).expect(200);
    await put(admin, 8, big).expect(200);
    const picture = { contentType: 'image/png', data: 'iVBORw0KGgo=' };
    await as(admin).put('/admin/brand/logo').send(picture).expect(409);
    await put(admin, 7).expect(409);
    await put(other, 7).expect(200);
    await put(admin, 8).expect(200);
    await as(admin).put('/admin/brand/logo').send(picture).expect(200);
    await put(admin, 8, big).expect(409);
    await put(admin, 7).expect(200);
  });
});
