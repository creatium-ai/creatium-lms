import { eq } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { ErrorBody, Setup } from '@open-lms/contracts';
import { schema } from '@open-lms/db';
import { openTestDb, seedOrganisation, type OpenTestDb } from '@open-lms/db/testing';
import { auditAbout, seedPrincipal } from '../../__tests__/people.js';
import { signedInAs } from '../../__tests__/test-app.js';
import { createApp } from '../../app.js';
import { type Principal } from '../../auth/principal.js';

const PATH = '/admin/setup';
const choices = { signIn: 'company', people: 'sync', content: 'bring' };
const unfinished = { choices: null, completedAt: null, version: 0, slug: null };
const first = { name: 'North', choices, version: 0 };
let t: OpenTestDb;
let org: string;
let admin: Principal;

beforeAll(async () => {
  t = await openTestDb();
});
beforeEach(async () => {
  org = await seedOrganisation(t.db);
  admin = await seedPrincipal(t, org, 'it_admin');
});
afterAll(() => t.close());

const as = (person: Principal) =>
  request(createApp({ db: t.db, authenticate: signedInAs(person) }));
const read = async (by = admin) => (await as(by).get(PATH).expect(200)).body;
const save = (body: object) => as(admin).put(PATH).send(body);

describe('organisation setup', () => {
  it('lets an IT admin read and save only their own organisation and records only changed fields', async () => {
    const other = await seedPrincipal(t, await seedOrganisation(t.db), 'it_admin');
    const untouched = await read(other);
    const [row] = await t.db
      .select()
      .from(schema.organisations)
      .where(eq(schema.organisations.id, org));
    expect(await read()).toEqual({ ...unfinished, name: row.name });

    const answer = await save({ ...first, name: '  North  ' }).expect(200);
    const saved = Setup.parse(answer.body);
    expect(saved).toEqual({
      ...first,
      version: 1,
      completedAt: expect.any(String),
      slug: null,
    });
    expect(await read()).toEqual(saved);
    expect(await read(other)).toEqual(untouched);
    expect(await auditAbout(t, other.organisationId)).toEqual([]);
    expect(await auditAbout(t, org)).toEqual([
      {
        action: 'organisation.setup_completed',
        actorType: 'person',
        actorId: admin.id,
        requestId: answer.headers['x-request-id'],
        details: { changed: ['name', 'signIn', 'people', 'content'] },
      },
    ]);

    const history = await as(admin)
      .get(`/audit-events?subjectType=organisation&subjectId=${org}`)
      .expect(200);
    expect(history.body.items).toMatchObject([
      {
        subject: { type: 'organisation', id: org, status: 'active', name: null },
        details: { changed: ['name', 'signIn', 'people', 'content'] },
      },
    ]);
    expect(history.text).not.toContain(first.name);
  });

  it('lets an admin read it', async () => {
    await as(await seedPrincipal(t, org, 'admin'))
      .get(PATH)
      .expect(200);
  });

  it.each(['author', 'manager', 'auditor', 'learner'] as const)(
    '%s cannot read or save setup',
    async (role) => {
      const caller = as(await seedPrincipal(t, org, ...(role === 'learner' ? [] : [role])));
      await caller.get(PATH).expect(403);
      await caller.put(PATH).send(first).expect(403);
      await caller.put(PATH).send({}).expect(403);
      expect(await auditAbout(t, org)).toEqual([]);
    },
  );

  it('refuses a save if the admin lost their role after sign-in', async () => {
    await t.db.delete(schema.roleAssignments).where(eq(schema.roleAssignments.userId, admin.id));
    await save(first).expect(403);
    expect(await auditAbout(t, org)).toEqual([]);
  });

  it('refuses a save if the admin was deactivated after sign-in', async () => {
    await t.db
      .update(schema.users)
      .set({ status: 'deactivated', deactivatedAt: new Date() })
      .where(eq(schema.users.id, admin.id));
    await save(first).expect(403);
    expect(await auditAbout(t, org)).toEqual([]);
  });

  it('checks the version before accepting a repeat and leaves stale requests untouched', async () => {
    await save({ ...first, version: 1 }).expect(409);
    const saved = (await save(first).expect(200)).body;
    const stale = await save(first).expect(409);
    expect(ErrorBody.parse(stale.body).error.code).toBe('conflict');
    await save({ ...first, name: 'Stale', choices: { ...choices, people: 'csv' } }).expect(409);
    expect((await save({ ...first, version: 1 }).expect(200)).body).toEqual(saved);
    expect(await read()).toEqual(saved);
    expect(await auditAbout(t, org)).toHaveLength(1);
  });

  it('increments once per edit and keeps the original time, even for a name-only change', async () => {
    const { completedAt } = (await save(first).expect(200)).body;
    const change = { ...first, choices: { ...choices, signIn: 'google' }, version: 1 };
    await save(change).expect(200);
    expect(await read()).toEqual({
      ...change,
      completedAt,
      version: 2,
      slug: null,
    });
    await save({ ...change, name: 'West', version: 2 }).expect(200);
    expect(await read()).toEqual({
      ...change,
      name: 'West',
      completedAt,
      version: 3,
      slug: null,
    });
    const details = (await auditAbout(t, org)).map((event) => event.details);
    expect(details).toHaveLength(3);
    expect(details).toContainEqual({ changed: ['signIn'] });
    expect(details).toContainEqual({ changed: ['name'] });
  });

  it('finishes with only the name, and can rename without finishing', async () => {
    const rename = { name: 'North', finish: false, version: 0 };
    expect((await save(rename).expect(200)).body).toEqual({ ...unfinished, name: 'North' });
    const { body } = await save({ name: 'North', version: 0 }).expect(200);
    expect(body).toMatchObject({ choices: null, completedAt: expect.any(String), version: 1 });
    await save({ name: 'North', version: 0 }).expect(409);
  });

  it('refuses the second of two tabs that rename before setup is finished', async () => {
    const { name: previousName, version } = await read();
    const rename = { previousName, version, finish: false };
    await save({ ...rename, name: 'North' }).expect(200);
    const late = await save({ ...rename, name: 'West' }).expect(409);
    expect(ErrorBody.parse(late.body).error.code).toBe('conflict');
    expect(await read()).toEqual({ ...unfinished, name: 'North' });
  });

  it('rejects extra, missing or invalid fields before writing anything', async () => {
    const before = await read();
    for (const changes of [
      { organisationId: await seedOrganisation(t.db) },
      { name: undefined },
      { name: '  ' },
      { name: 'x'.repeat(81) },
      { name: 'a\0b' },
      { finish: false },
      { finish: true },
      { choices: null },
      { choices: { ...choices, signIn: 'code' } },
      { choices: { ...choices, people: 'other' } },
      { choices: { ...choices, content: 'other' } },
      { choices: { ...choices, color: 'red' } },
      { choices: { signIn: 'company' } },
      { version: undefined },
      { version: '0' },
      { version: -1 },
      { version: 1.5 },
    ]) {
      const response = await save({ ...first, ...changes }).expect(400);
      expect(ErrorBody.parse(response.body).error.code).toBe('validation_failed');
    }
    expect(await read()).toEqual(before);
    expect(await auditAbout(t, org)).toEqual([]);
  });
});
