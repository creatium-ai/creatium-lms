import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  AuditEventsPage,
  ErrorBody,
  GroupRoleMapping,
  GroupRoleMappingList,
  permissionsOf,
  ROLES,
} from '@open-lms/contracts';
import { seedOrganisation, seedUnit } from '@open-lms/db/testing';
import { openWorld, type Caller, type World } from '../../__tests__/org-tree-world.js';
import { PERSON, signedInAs } from '../../__tests__/test-app.js';
import { createApp } from '../../app.js';

const PATH = '/admin/group-role-mappings';
const mapping = { groupPath: '/Sales/North', role: 'manager' };
const pathOf = (id: string) => `${PATH}/${id}`;
let w: World;
let org: string;
let admin: Caller;

beforeAll(async () => {
  w = await openWorld();
});

beforeEach(async () => {
  org = await seedOrganisation(w.db);
  admin = await w.signedIn(org, 'admin');
});

afterAll(async () => {
  await w.close();
});

const audits = (targetId: string) =>
  w.db.query.auditEvents.findMany({ where: (event, { eq }) => eq(event.targetId, targetId) });

describe('administering sign-in group role mappings', () => {
  it('creates, shows, edits and removes a mapping, keeping the mapping history after deletion', async () => {
    const as = w.as(admin);
    const created = await as.post(PATH).send(mapping).expect(201);
    const { id, createdAt } = GroupRoleMapping.parse(created.body);
    const path = pathOf(id);
    expect(created.body).toEqual({ ...mapping, id, createdAt, orgUnitId: null });
    expect((await as.get(path).expect(200)).body).toEqual(created.body);
    const listed = await as.get(PATH).expect(200);
    expect(GroupRoleMappingList.parse(listed.body)).toEqual({ items: [created.body] });

    const changes = { groupPath: '/Sales/Authors', role: 'author' };
    const edited = await as.patch(path).send(changes).expect(200);
    expect(edited.body).toEqual({ ...created.body, ...changes });
    expect((await as.get(path).expect(200)).body).toEqual(edited.body);

    const removed = await as.delete(path).expect(204);
    expect(removed.text).toBe('');
    await as.get(path).expect(404);
    await as.delete(path).expect(404);
    expect((await as.get(PATH).expect(200)).body).toEqual({ items: [] });

    const events = await audits(id);
    expect(events).toHaveLength(3);
    const history = await as
      .get(`/audit-events?subjectType=group_role_mapping&subjectId=${id}`)
      .expect(200);
    const { items } = AuditEventsPage.parse(history.body);
    expect(items).toHaveLength(3);
    const before = { ...mapping, orgUnitId: 'organisation' };
    const after = { ...changes, orgUnitId: 'organisation' };
    for (const [action, response, details] of [
      ['created', created, before],
      [
        'updated',
        edited,
        {
          ...after,
          previousRole: before.role,
          previousGroupPath: before.groupPath,
          previousOrgUnitId: before.orgUnitId,
        },
      ],
      ['deleted', removed, after],
    ] as const) {
      expect(events).toContainEqual(
        expect.objectContaining({
          action: `group_role_mapping.${action}`,
          organisationId: org,
          targetType: 'group_role_mapping',
          actorType: 'person',
          actorId: admin.id,
          requestId: response.headers['x-request-id'],
          details,
        }),
      );
      expect(items).toContainEqual(
        expect.objectContaining({
          action: `group_role_mapping.${action}`,
          subject: { type: 'group_role_mapping', id, name: null, status: 'deleted' },
          details,
        }),
      );
    }
  });

  it('checks the role and unit together after a partial change and lets null clear the unit', async () => {
    const as = w.as(admin);
    const orgUnitId = await seedUnit(w.db, org);
    const scoped = { ...mapping, orgUnitId };
    const { body } = await as.post(PATH).send(scoped).expect(201);
    expect(body).toMatchObject(scoped);
    const path = pathOf(body.id);
    const invalid = await as.patch(path).send({ role: 'admin' }).expect(400);
    expect(ErrorBody.parse(invalid.body).error.code).toBe('validation_failed');
    expect((await as.get(path)).body).toEqual(body);

    const wide = { orgUnitId: null, role: 'admin' };
    const changed = await as.patch(path).send(wide).expect(200);
    expect(changed.body).toEqual({ ...body, ...wide });
    await as.patch(path).send({ orgUnitId }).expect(400);
    expect((await as.get(path)).body).toEqual(changed.body);
    expect(await audits(body.id)).toHaveLength(2);
  });

  it('lists the name of the unit a role is held over, and none for the organisation', async () => {
    const as = w.as(admin);
    const orgUnitId = await seedUnit(w.db, org, { name: 'North' });
    const scoped = await as.post(PATH).send({ ...mapping, orgUnitId });
    const wide = await as.post(PATH).send({ ...mapping, groupPath: '/Sales/South' });

    const { body } = await as.get(PATH).expect(200);
    expect(GroupRoleMappingList.parse(body)).toEqual(body);
    expect(body).toEqual({ items: [{ ...scoped.body, orgUnitName: 'North' }, wide.body] });
  });

  // The names in the list are of any unit, so whoever may read it has to see every one of them.
  it('is only for roles that see all units', () => {
    const readers = ROLES.filter((role) => permissionsOf([role]).includes('roles.manage'));
    expect(readers).toEqual(['it_admin', 'admin']);
    for (const role of readers) {
      expect(permissionsOf([role])).toContain('people.read');
    }
  });

  it('requires roles.manage across the organisation for every operation', async () => {
    const { body } = await w.as(admin).post(PATH).send(mapping).expect(201);
    const unitManager = await w.signedIn(org);
    await w.giveOver(org, unitManager.id, await seedUnit(w.db, org));
    const manager = await w.signedIn(org, 'manager');
    const path = pathOf(body.id);
    for (const [method, url] of [
      ['get', PATH],
      ['get', path],
      ['post', PATH],
      ['patch', path],
      ['delete', path],
    ] as const) {
      await request(w.app)[method](url).expect(401);
      await w.as(unitManager)[method](url).expect(403);
      await w.as(manager)[method](url).expect(403);
    }
    expect(await audits(body.id)).toHaveLength(1);
  });

  it('lets an admin give, change and remove the IT admin role through a group', async () => {
    const as = w.as(admin);
    const { body } = await as
      .post(PATH)
      .send({ groupPath: '/Owners', role: 'it_admin' })
      .expect(201);
    await as.patch(pathOf(body.id)).send({ groupPath: '/IT' }).expect(200);
    await as.patch(pathOf(body.id)).send({ role: 'author' }).expect(200);
    await as.delete(pathOf(body.id)).expect(204);
  });

  it('cannot use a higher role granted by a concurrent sign-in after this request authenticated', async () => {
    const itAdmin = await w.signedIn(org, 'admin', 'it_admin');
    const high = { groupPath: '/Owners', role: 'it_admin' };
    const { body } = await w.as(itAdmin).post(PATH).send(high).expect(201);
    const earlier = {
      ...PERSON,
      id: itAdmin.id,
      organisationId: org,
      roles: ['manager'],
      permissions: permissionsOf(['admin']),
    };
    const app = createApp({ db: w.db, authenticate: signedInAs(earlier) });
    await request(app)
      .post(PATH)
      .send({ ...high, groupPath: '/IT' })
      .expect(403);
    await request(app).patch(pathOf(body.id)).send({ role: 'admin' }).expect(403);
    await request(app).delete(pathOf(body.id)).expect(403);
    expect(await audits(body.id)).toHaveLength(1);
  });

  it('hides another organisation’s mappings and units on reads and writes', async () => {
    const otherOrg = await seedOrganisation(w.db);
    const other = w.as(await w.signedIn(otherOrg, 'admin'));
    const { body } = await other.post(PATH).send(mapping).expect(201);
    const as = w.as(admin);
    expect((await as.get(PATH).expect(200)).body).toEqual({ items: [] });
    const path = pathOf(body.id);
    await as.get(path).expect(404);
    await as.patch(path).send({ role: 'author' }).expect(404);
    await as.delete(path).expect(404);
    expect((await other.get(path)).body).toEqual(body);
    const orgUnitId = await seedUnit(w.db, otherOrg);
    await as
      .post(PATH)
      .send({ ...mapping, orgUnitId })
      .expect(404);
    const own = await as.post(PATH).send(mapping).expect(201);
    await as.patch(pathOf(own.body.id)).send({ orgUnitId }).expect(404);
    expect((await as.get(PATH)).body).toEqual({ items: [own.body] });
  });

  it('reports duplicate grants as conflicts but keeps case, scope and role distinct', async () => {
    const as = w.as(admin);
    await as.post(PATH).send(mapping).expect(201);
    const duplicate = await as
      .post(PATH)
      .send({ ...mapping, orgUnitId: null })
      .expect(409);
    expect(ErrorBody.parse(duplicate.body).error.code).toBe('conflict');
    await as
      .post(PATH)
      .send({ ...mapping, role: 'author' })
      .expect(201);
    const orgUnitId = await seedUnit(w.db, org);
    await as
      .post(PATH)
      .send({ ...mapping, orgUnitId })
      .expect(201);
    const lower = await as
      .post(PATH)
      .send({ ...mapping, groupPath: '/sales/north' })
      .expect(201);
    const path = pathOf(lower.body.id);
    await as.patch(path).send({ groupPath: mapping.groupPath }).expect(409);
    expect((await as.get(path)).body).toEqual(lower.body);
    expect(await audits(lower.body.id)).toHaveLength(1);
  });

  it('rejects malformed ids, unsupported roles, invalid paths, extra fields and empty edits', async () => {
    const as = w.as(admin);
    const { body } = await as.post(PATH).send(mapping).expect(201);
    const path = pathOf(body.id);
    for (const changes of [
      { groupPath: 'Sales' },
      { groupPath: '/A//B' },
      { role: 'unknown' },
      { orgUnitId: 'x' },
      { organisationId: org },
      { role: 'author', orgUnitId: await seedUnit(w.db, org) },
    ]) {
      await as
        .post(PATH)
        .send({ ...mapping, ...changes })
        .expect(400);
      await as.patch(path).send(changes).expect(400);
    }
    await as.patch(path).send({}).expect(400);
    await as.get(pathOf('bad')).expect(400);
    await as.patch(pathOf('bad')).send(mapping).expect(400);
    await as.delete(pathOf('bad')).expect(400);
    expect((await as.get(PATH)).body).toEqual({ items: [body] });
    expect(await audits(body.id)).toHaveLength(1);
  });
});
