import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { COMPANY_POLICY_LIMITS, SAY_ACCEPT_AGAIN } from '@open-lms/contracts';
import { schema } from '@open-lms/db';
import { openTestDb, seedOrganisation, seedPerson, type OpenTestDb } from '@open-lms/db/testing';
import { auditAbout, seedPrincipal } from '../../__tests__/people.js';
import { signedInAs, testApp } from '../../__tests__/test-app.js';
import { type Principal } from '../../auth/principal.js';
import { policyPeopleCsv } from '../../company-policies/people-csv.js';
import { actorOf } from '../../people/answer.js';
import { registerCompanyPolicyRoutes } from '../company-policies.js';
import { registerMyCompanyPolicyRoutes } from '../my-company-policies.js';

const POLICIES = '/company-policies';
const GIVEN = {
  title: 'Code of conduct',
  content: { kind: 'text', text: 'Be kind.' },
  mustAccept: true,
  publish: true,
};

let t: OpenTestDb;
let org: string;
let admin: Principal;

beforeAll(async () => {
  t = await openTestDb();
});
afterAll(() => t.close());
beforeEach(async () => {
  org = await seedOrganisation(t.db);
  admin = await seedPrincipal(t, org, 'it_admin');
});

const as = (who: Principal) =>
  request(
    testApp((api) => {
      registerCompanyPolicyRoutes(api, () => t.db);
      registerMyCompanyPolicyRoutes(api, () => t.db);
    }, signedInAs(who)).app,
  );
const create = (more: object = {}, who = admin) =>
  as(who)
    .post(POLICIES)
    .send({ ...GIVEN, key: randomUUID(), ...more });
const change = (id: string, body: object) =>
  as(admin)
    .put(`${POLICIES}/${id}`)
    .send({ ...GIVEN, ...body });
const list = async () => (await as(admin).get(POLICIES).expect(200)).body.items;
/** The parts of the request that an error names. */
const paths = ({ body }: request.Response): string[] =>
  (body.error.details ?? []).map(({ path }: { path: string }) => path);
const open = async (who: Principal) =>
  (await as(who).get('/me/company-policies/open').expect(200)).body;
const accept = (who: Principal, id: string, version: number) =>
  as(who).post(`/me/company-policies/${id}/accept`).send({ version });

describe('the policies of a company', () => {
  it('are made, listed and changed', async () => {
    expect(await list()).toEqual([]);
    const { body: made } = await create().expect(201);
    expect(made).toEqual({
      ...{ id: expect.any(String), title: GIVEN.title, content: GIVEN.content },
      ...{ mustAccept: true, version: 1, revision: 0, publishedAt: expect.any(String) },
      ...{ accepted: 0, people: 1, stoppedAt: null },
    });
    const next = { content: { kind: 'link', url: 'https://example.test/rules' } };
    const { body } = await change(made.id, { ...next, revision: 0, acceptAgain: true }).expect(200);
    expect(body).toMatchObject({ ...next, version: 2, revision: 1 });
    const { body: one } = await as(admin).get(`${POLICIES}/${made.id}`).expect(200);
    expect(one).toEqual(body);
    const { content: _content, revision: _revision, ...summary } = body;
    expect(await list()).toEqual([summary]);
  });

  it('are written as a page, which a learner gets as it is', async () => {
    const color = { type: 'color', attrs: { color: '#C00000' } };
    const text = { type: 'text', text: 'Be kind.', marks: [{ type: 'bold' }, color] };
    const doc = { type: 'doc', content: [{ type: 'paragraph', content: [text] }] };
    const content = { kind: 'page', doc };
    const { body: made } = await create({ content }).expect(201);
    expect(made.content).toEqual(content);
    const learner = await seedPrincipal(t, org, 'learner');
    expect((await open(learner)).policy.content).toEqual(content);
    const { body: mine } = await as(learner).get(`/me/company-policies/${made.id}`).expect(200);
    expect(mine.content).toEqual(content);
  });

  it.each([
    ['a link that runs code', { type: 'link', attrs: { href: 'javascript:alert(1)' } }],
    ['a style of its own', { type: 'color', attrs: { color: 'red;position:fixed' } }],
    ['a mark nobody knows', { type: 'onclick' }],
  ])('are refused as a page with %s, whoever sends it', async (_what, mark) => {
    const text = { type: 'text', text: 'Read', marks: [mark] };
    const doc = { type: 'doc', content: [{ type: 'paragraph', content: [text] }] };
    await create({ content: { kind: 'page', doc } }).expect(400);
    await create({ content: { kind: 'page', doc: '<p>Read</p>' } }).expect(400);
    expect(await list()).toEqual([]);
  });

  it('say what stands in the way', async () => {
    const key = randomUUID();
    const { body: made } = await create({ key }).expect(201);
    expect((await create({ key }).expect(201)).body).toEqual(made);
    expect(paths(await create({ key, title: 'Other' }).expect(409))).toEqual(['body.key']);
    const unsaid = await change(made.id, { title: 'New', revision: 0 }).expect(400);
    expect(paths(unsaid)).toEqual([SAY_ACCEPT_AGAIN]);
    expect(paths(await change(made.id, { revision: 7 }).expect(409))).toEqual(['body.revision']);
    await create({ content: { kind: 'link', url: 'http://example.test' } }).expect(400);
    for (let at = 1; at < COMPANY_POLICY_LIMITS.policies; at++) {
      await create({ publish: false }).expect(201);
    }
    expect(paths(await create().expect(409))).toEqual(['limit']);
  });

  it('are deleted only as drafts', async () => {
    const remove = (id: string, revision: number) =>
      as(admin).delete(`${POLICIES}/${id}`).query({ revision });
    const { body: draft } = await create({ publish: false }).expect(201);
    const { body: published } = await create().expect(201);
    await as(admin).delete(`${POLICIES}/${draft.id}`).expect(400);
    expect(paths(await remove(draft.id, 4).expect(409))).toEqual(['body.revision']);
    expect(paths(await remove(published.id, 0).expect(409))).toEqual(['version']);
    await remove(draft.id, 0).expect(204);
    await remove(draft.id, 0).expect(404);
    expect((await list()).map(({ id }: { id: string }) => id)).toEqual([published.id]);
  });

  it('are stopped once they were published, and then stay as they are', async () => {
    const stop = (id: string, body: object = { revision: 0 }) =>
      as(admin).post(`${POLICIES}/${id}/stop`).send(body);
    const { body: made } = await create().expect(201);
    await stop(made.id, {}).expect(400);
    expect(paths(await stop(made.id, { revision: 3 }).expect(409))).toEqual(['body.revision']);
    const { body: stopped } = await stop(made.id).expect(200);
    expect(stopped).toEqual({ ...made, stoppedAt: expect.any(String), revision: 1 });
    expect((await stop(made.id).expect(200)).body).toEqual(stopped);
    expect(paths(await change(made.id, { revision: 1 }).expect(409))).toEqual(['stoppedAt']);
    const { body: draft } = await create({ publish: false }).expect(201);
    expect(paths(await stop(draft.id).expect(409))).toEqual(['version']);
    const other = await seedPrincipal(t, await seedOrganisation(t.db), 'it_admin');
    await as(other).post(`${POLICIES}/${made.id}/stop`).send({ revision: 1 }).expect(404);
    const manager = await seedPrincipal(t, org, 'manager');
    await as(manager).post(`${POLICIES}/${made.id}/stop`).send({ revision: 1 }).expect(403);
  });

  it('answer a save that is sent again after a lost answer as they did the first time', async () => {
    const { body: made } = await create().expect(201);
    const given = { title: 'New', revision: 0, acceptAgain: true };
    const first = await change(made.id, given).expect(200);
    expect((await change(made.id, given).expect(200)).body).toEqual(first.body);
  });

  it('are closed to everybody who may not change the company settings', async () => {
    const { body: made } = await create().expect(201);
    for (const role of ['manager', 'author', 'auditor'] as const) {
      const who = await seedPrincipal(t, org, role);
      await as(who).get(POLICIES).expect(403);
      await create({}, who).expect(403);
      await as(who)
        .put(`${POLICIES}/${made.id}`)
        .send({ ...GIVEN, revision: 0 })
        .expect(403);
      await as(who).delete(`${POLICIES}/${made.id}`).query({ revision: 0 }).expect(403);
      await as(who).get(`${POLICIES}/${made.id}/people`).expect(403);
      await as(who).get(`${POLICIES}/${made.id}/people/export`).expect(403);
    }
  });

  it('are not there for another company', async () => {
    const { body: made } = await create().expect(201);
    const other = await seedPrincipal(t, await seedOrganisation(t.db), 'it_admin');
    const its = as(other);
    await its.get(`${POLICIES}/${made.id}`).expect(404);
    await its
      .put(`${POLICIES}/${made.id}`)
      .send({ ...GIVEN, revision: 0 })
      .expect(404);
    await its.get(`${POLICIES}/${made.id}/people`).expect(404);
    await its.get(`${POLICIES}/${made.id}/people/export`).expect(404);
    await its.get(`/me/company-policies/${made.id}`).expect(404);
    await accept(other, made.id, 1).expect(404);
    expect(await open(other)).toEqual({ policy: null, left: 0 });
  });
});

describe('a person', () => {
  it('is asked, accepts once, and reads it again later', async () => {
    const learner = await seedPrincipal(t, org);
    expect(await open(learner)).toEqual({ policy: null, left: 0 });
    const { body: made } = await create().expect(201);
    expect(await open(learner)).toEqual({
      policy: { id: made.id, title: GIVEN.title, version: 1, content: GIVEN.content },
      left: 1,
    });
    await accept(learner, made.id, 1).expect(204);
    await accept(learner, made.id, 1).expect(204);
    expect(await open(learner)).toEqual({ policy: null, left: 0 });
    const { body: mine } = await as(learner).get('/me/company-policies').expect(200);
    expect(mine.items).toEqual([
      {
        ...{ id: made.id, title: GIVEN.title, url: null, version: 1 },
        ...{ acceptedVersion: 1, acceptedAt: expect.any(String) },
      },
    ]);
    const found = (search: string) => as(learner).get('/me/company-policies').query({ search });
    expect((await found('KIND').expect(200)).body).toEqual(mine);
    expect((await found('nobody').expect(200)).body).toEqual({ items: [] });
    await found('').expect(400);
    const { body: words } = await as(learner).get(`/me/company-policies/${made.id}`).expect(200);
    expect(words).toEqual({ title: GIVEN.title, version: 1, content: GIVEN.content });
  });

  it('never gets the answer of someone else in the company', async () => {
    const { body: made } = await create().expect(201);
    await accept(admin, made.id, 1).expect(204);
    const learner = await seedPrincipal(t, org);
    const { body } = await as(learner).get('/me/company-policies').expect(200);
    expect(body.items).toMatchObject([{ id: made.id, acceptedAt: null, acceptedVersion: null }]);
  });

  it('is told when the words have changed since they were read', async () => {
    const { body: made } = await create().expect(201);
    await change(made.id, { title: 'New', revision: 0, acceptAgain: true }).expect(200);
    expect(paths(await accept(admin, made.id, 1).expect(409))).toEqual(['body.version']);
    expect(await open(admin)).toMatchObject({ left: 1 });
  });
});

describe('who accepted a policy', () => {
  it('is a list in pages, of everybody or a part', async () => {
    const { body: made } = await create().expect(201);
    const learner = await seedPrincipal(t, org);
    await accept(learner, made.id, 1).expect(204);
    const read = async (query: string) =>
      (await as(admin).get(`${POLICIES}/${made.id}/people?${query}`).expect(200)).body;
    expect(await read('accepted=yes')).toMatchObject({
      items: [{ id: learner.id, acceptedVersion: 1 }],
      ...{ nextCursor: null, total: 1 },
    });
    expect(await read('accepted=no')).toMatchObject({
      items: [{ id: admin.id, acceptedVersion: null, acceptedAt: null }],
    });
    const first = await read('limit=1');
    expect(first).toMatchObject({ total: 2, nextCursor: expect.any(String) });
    const second = await read(`limit=1&cursor=${encodeURIComponent(first.nextCursor)}`);
    expect(second.nextCursor).toBeNull();
    expect(new Set([first.items[0].id, second.items[0].id])).toEqual(
      new Set([admin.id, learner.id]),
    );
  });

  it('is a file whose cells no spreadsheet runs, and is in the audit log', async () => {
    const { body: made } = await create({ title: '=1+1' }).expect(201);
    await seedPerson(t.db, org, { displayName: '@SUM(1)', email: 'sum@example.test' });
    await accept(admin, made.id, 1).expect(204);
    const res = await as(admin).get(`${POLICIES}/${made.id}/people/export`).expect(200);
    expect(res.headers).toMatchObject({
      'content-type': 'text/csv; charset=utf-8',
      'content-disposition': 'attachment; filename=policy-people.csv',
      'cache-control': 'no-store',
    });
    const [header, ...rows] = res.text.trimEnd().split('\r\n');
    expect(header).toBe(
      '\ufeff"Name","Email","Policy","Accepted","Version accepted","Accepted on (UTC)","Has left"',
    );
    expect(rows).toHaveLength(2);
    expect(rows).toContain(`"'@SUM(1)","sum@example.test","'=1+1","Not yet","","",""`);
    expect(rows.some((row) => /"Yes","1","\d{4}-/.test(row))).toBe(true);
    const about = await auditAbout(t, made.id);
    expect(about.map(({ action }) => action)).toContain('company_policy.people_exported');
  });

  it('has who left as well, and says who is not asked', async () => {
    const { body: made } = await create().expect(201);
    const learner = await seedPrincipal(t, org);
    await accept(learner, made.id, 1).expect(204);
    const gone = { status: 'deactivated', deactivatedAt: new Date() } as const;
    await t.db.update(schema.users).set(gone).where(eq(schema.users.id, learner.id));
    await change(made.id, { mustAccept: false, revision: 0 }).expect(200);
    const { text } = await as(admin).get(`${POLICIES}/${made.id}/people/export`).expect(200);
    const rows = text.trimEnd().split('\r\n').slice(1);
    expect(rows).toHaveLength(2);
    expect(rows.filter((row) => /"Yes","1","\d{4}-[^"]+","Yes"$/.test(row))).toHaveLength(1);
    expect(rows.filter((row) => row.endsWith('"Not asked","","",""'))).toHaveLength(1);
  });

  it('is refused, not cut short, when it holds too many people', async () => {
    const { body: made } = await create().expect(201);
    await seedPerson(t.db, org);
    const actor = actorOf(admin, randomUUID());
    await expect(policyPeopleCsv(t.db, actor, made.id, 1)).rejects.toMatchObject({
      code: 'query_too_broad',
    });
    const taken = async () =>
      (await auditAbout(t, made.id)).filter(({ action }) => action.endsWith('people_exported'));
    expect(await taken()).toEqual([]);
    expect(await policyPeopleCsv(t.db, actor, made.id, 2)).toContain('"Not yet"');
    expect(await taken()).toHaveLength(1);
  });
});
