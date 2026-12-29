import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { ErrorBody, Group } from '@open-lms/contracts';
import { openTestDb, seedOrganisation, type OpenTestDb } from '@open-lms/db/testing';
import { caller, groupRow, groupsApp, seedGroup } from '../../__tests__/groups.js';
import { localRequest } from '../../__tests__/local-request.js';
import { type Principal } from '../../auth/principal.js';
import { buildApiDocument } from '../../openapi/document.js';

let t: OpenTestDb;
let org: string;
let admin: Principal;
let id: string;
let url: string;
const path = '/North/Training';
const change = (directoryPath: string | null, seen: string | null = null) => ({
  directoryPath,
  was: { directoryPath: seen },
});
const read = (who = admin, where = url) => localRequest(groupsApp(t, who).app, 'get', where);
const edit = (body: object, who = admin, where = url) =>
  localRequest(groupsApp(t, who).app, 'patch', where, body);
const audit = () =>
  t.db.query.auditEvents.findMany({ where: (row, { eq }) => eq(row.targetId, id) });

beforeAll(async () => {
  t = await openTestDb();
});
afterAll(() => t.close());
beforeEach(async () => {
  org = await seedOrganisation(t.db);
  admin = caller(org, 'admin');
  id = await seedGroup(t, org);
  url = `/groups/${id}`;
});

describe('the directory path of a group', () => {
  it('shows the link only to people administrators on the single group', async () => {
    expect(await read()).toMatchObject({ status: 200, body: { directoryPath: null } });
    const saved = await edit(change(path));
    expect(Group.parse(saved.body).directoryPath).toBe(path);
    expect(await read()).toMatchObject({ status: 200, body: { directoryPath: path } });
    const list = await read(admin, '/groups');
    expect(list).toMatchObject({ status: 200, body: { items: [{ id }] } });
    expect(list.body).not.toHaveProperty(['items', 0, 'directoryPath']);
    const learner = caller(org);
    expect((await read(learner)).status).toBe(403);
    expect((await edit(change(null, path), learner)).status).toBe(403);

    for (const role of ['manager', 'auditor'] as const) {
      const reader = caller(org, role);
      const result = await read(reader);
      expect(result.status).toBe(200);
      expect(result.body).not.toHaveProperty('directoryPath');
      expect((await edit(change(null, path), reader)).status).toBe(403);
    }
    expect((await groupRow(t, id))?.directoryPath).toBe(path);
  });

  it('records the actor and request only for a real change and keeps the link on rename', async () => {
    const first = await edit(change(path));
    expect(first.status).toBe(200);
    expect((await edit(change(path))).status).toBe(200);
    expect(await audit()).toMatchObject([
      {
        action: 'group.updated',
        actorId: admin.id,
        organisationId: org,
        targetType: 'group',
        requestId: first.headers['x-request-id'],
        details: { changed: ['directoryPath'] },
      },
    ]);
    expect((await edit({ name: 'New name' })).status).toBe(200);
    expect((await read()).body).toHaveProperty('directoryPath', path);
    const removed = await edit(change(null, path));
    expect(removed).toMatchObject({ status: 200, body: { directoryPath: null } });
    const edits = (await audit()).filter((row) => row.action === 'group.updated');
    expect(edits).toHaveLength(3);
    expect(
      edits.find((row) => row.requestId === removed.headers['x-request-id'])?.details,
    ).toMatchObject({ changed: ['directoryPath'] });
  });

  it('does not reveal or edit a group elsewhere and permits the same path there', async () => {
    const other = await seedOrganisation(t.db);
    const theirs = caller(other, 'admin');
    expect((await edit(change(path))).status).toBe(200);
    expect((await read(theirs)).status).toBe(404);
    expect((await edit(change(null, path), theirs)).status).toBe(404);
    const where = `/groups/${await seedGroup(t, other)}`;
    expect((await edit(change(path), theirs, where)).status).toBe(200);
    expect((await groupRow(t, id))?.directoryPath).toBe(path);
    expect(await audit()).toHaveLength(1);
  });

  it('does not offer or accept a link for a SCIM group', async () => {
    const scim = await seedGroup(t, org, { source: 'scim' });
    const where = `/groups/${scim}`;
    expect((await read(admin, where)).body).not.toHaveProperty('directoryPath');
    expect((await edit(change(path), admin, where)).status).toBe(409);
  });

  it.each([
    { directoryPath: path },
    change('saml:school:North'),
    change('/' + 'a'.repeat(512)),
    { ...change(path), organisationId: crypto.randomUUID() },
  ])('leaves the group and log alone for invalid input %j', async (body) => {
    const before = await groupRow(t, id);
    expect((await edit(body)).status).toBe(400);
    expect(await groupRow(t, id)).toEqual(before);
    expect(await audit()).toEqual([]);
  });

  it('rejects a body over the shared JSON limit before processing any fields', async () => {
    const reply = await edit(change('/' + 'a'.repeat(1024 * 1024)));
    expect(reply).toMatchObject({ status: 413, body: { error: { code: 'payload_too_large' } } });
    expect(await audit()).toEqual([]);
  });

  it('lets only one of two groups link to the same path at once', async () => {
    const other = await seedGroup(t, org);
    const responses = await Promise.all(
      [id, other].map((groupId) => edit(change(path), admin, `/groups/${groupId}`)),
    );
    expect(responses.map(({ status }) => status).sort()).toEqual([200, 409]);
    const error = ErrorBody.parse(responses.find((r) => r.status === 409)?.body).error;
    expect(error.details?.[0].path).toBe('body.directoryPath');
  });

  it('refuses a competing edit, including when the only difference is a space', async () => {
    const responses = await Promise.all([path, path + ' '].map((p) => edit(change(p))));
    expect(responses.map(({ status }) => status).sort()).toEqual([200, 409]);
    const error = ErrorBody.parse(responses.find((r) => r.status === 409)?.body).error;
    expect(error.details?.[0].path).toBe('directoryPath');
    expect((await groupRow(t, id))?.directoryPath).toBe(
      Group.parse(responses.find((r) => r.status === 200)?.body).directoryPath,
    );
    expect(await audit()).toHaveLength(1);
  });

  it('describes the path, previous value, limits and conflicts in OpenAPI', () => {
    const { document, problems } = buildApiDocument(groupsApp(t, admin).api.routes);
    expect(problems).toEqual([]);
    const { get, patch } = document.paths['/groups/{id}'];
    const answer = ['responses', '200', 'content', 'application/json', 'schema', 'properties'];
    const body = ['requestBody', 'content', 'application/json', 'schema', 'properties'];
    const anyOf = [expect.objectContaining({ type: 'string', maxLength: 512 }), { type: 'null' }];
    for (const operation of [get, patch]) {
      expect(operation).toHaveProperty([...answer, 'directoryPath']);
      expect(operation).toHaveProperty(['responses', '404']);
    }
    expect(patch).toHaveProperty(
      ['responses', '409', 'x-error-codes'],
      expect.arrayContaining(['conflict']),
    );
    expect(patch).toHaveProperty(
      [...body, 'directoryPath', 'description'],
      expect.stringContaining('was.directoryPath'),
    );
    expect(patch).toHaveProperty(
      [...body, 'was', 'properties', 'directoryPath'],
      expect.objectContaining({ anyOf }),
    );
  });
});
