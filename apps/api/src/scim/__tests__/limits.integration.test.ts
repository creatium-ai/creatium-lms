import express from 'express';
import request from 'supertest';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { openTestDb, seedOrganisation, type OpenTestDb } from '@open-lms/db/testing';
import { scimClient } from '../../__tests__/scim.js';
import { mountScim } from '../endpoint.js';
import { scimLimits } from '../limits.js';

const ERROR = 'urn:ietf:params:scim:api:messages:2.0:Error';
let t: OpenTestDb;
let token: string;
let other: string;

beforeAll(async () => {
  t = await openTestDb();
  ({ token } = await scimClient(t, await seedOrganisation(t.db)));
  ({ token: other } = await scimClient(t, await seedOrganisation(t.db)));
});

afterAll(async () => {
  await t.close();
});

const appWith = (limits: { perToken?: number; refusedPerAddress?: number }) => {
  const app = express();
  mountScim(
    app,
    () => t.db,
    () => undefined,
    undefined,
    scimLimits(limits),
  );
  return (bearer: string) =>
    request(app).get('/scim/v2/Users').auth(bearer, { type: 'bearer' }).set('Host', 'lms.test');
};

it('answers a directory that sends too much in the SCIM format, with the time to wait', async () => {
  const list = appWith({ perToken: 2 });
  await list(token).expect(200);
  await list(token).expect(200);
  const res = await list(token)
    .expect('Content-Type', /application\/scim\+json/)
    .expect('Cache-Control', 'no-store')
    .expect(429);
  expect(Number(res.headers['retry-after'])).toBeGreaterThan(0);
  expect(Number(res.headers['retry-after'])).toBeLessThanOrEqual(60);
  expect(res.body).toEqual({
    schemas: [ERROR],
    status: '429',
    detail: 'Too many requests. Try again later',
  });
  await list(other).expect(200);
});

it('stops guessing from one address, while a connected directory goes on', async () => {
  const list = appWith({ refusedPerAddress: 2 });
  await list(token).expect(200);
  await list('nonsense').expect(401);
  await list(`${token.slice(0, -1)}${token.endsWith('A') ? 'B' : 'A'}`).expect(401);
  await list('nonsense').expect(429);
  await list(token).expect(200);
});
