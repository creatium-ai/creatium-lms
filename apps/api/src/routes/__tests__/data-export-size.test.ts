import { randomBytes } from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { ErrorBody } from '@open-lms/contracts';
import { schema } from '@open-lms/db';
import {
  openTestDb,
  seedOrganisation,
  seedPersonData,
  type OpenTestDb,
} from '@open-lms/db/testing';
import { auditAbout, seedPrincipal } from '../../__tests__/people.js';
import { asBytes, readZip } from '../../__tests__/read-zip.js';
import { signedInAs, testApp } from '../../__tests__/test-app.js';
import { type Principal } from '../../auth/principal.js';
import { registerDataExportRoutes } from '../data-export.js';

// Random, so it hardly packs: as hex about 100,000 bytes.
const saved = randomBytes(100_000).toString('hex');
let t: OpenTestDb;
let admin: Principal;
let person: string;

beforeAll(async () => {
  t = await openTestDb();
  const company = await seedOrganisation(t.db);
  admin = await seedPrincipal(t, company, 'admin');
  person = (await seedPersonData(t.db, company)).person.id;
  await t.db.update(schema.scormAttempts).set({ live: { suspendData: saved } });
});
afterAll(() => t.close());

const serverWith = (most?: number) =>
  testApp((api) => registerDataExportRoutes(api, () => t.db, most), signedInAs(admin)).app;

it('refuses a file that gets too large, does not log it, and frees the place', async () => {
  const before = await auditAbout(t, person);
  const app = serverWith(50_000);
  for (let tries = 0; tries < 2; tries += 1) {
    const reply = await request(app).get(`/people/${person}/data-export`);
    expect(reply.status).toBe(413);
    expect(ErrorBody.parse(reply.body).error.code).toBe('payload_too_large');
    expect(reply.headers['content-disposition']).toBeUndefined();
  }
  expect(await auditAbout(t, person)).toEqual(before);
  // The limit is for each file, and this one is small.
  expect((await request(app).get('/me/data-export')).status).toBe(200);
});

it('sends the pieces one after the other, with the length of all, and never joins them', async () => {
  const concat = vi.spyOn(Buffer, 'concat');
  const reply = await request(serverWith())
    .get(`/people/${person}/data-export`)
    .buffer(true)
    .parse(asBytes);
  const joined = concat.mock.results.map(({ value }) => (value as Buffer).length);
  concat.mockRestore();

  const zip = reply.body as Buffer;
  expect(reply.status).toBe(200);
  expect(Number(reply.headers['content-length'])).toBe(zip.length);
  expect(zip.length).toBeGreaterThan(100_000);
  expect((await readZip(zip))['lesson-data.json']).toContain(saved);
  // Once: this test, as it reads the answer.
  expect(joined.filter((length) => length > 100_000)).toEqual([zip.length]);
});
