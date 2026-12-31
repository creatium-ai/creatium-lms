import { afterAll, beforeAll, expect, it } from 'vitest';
import { ErrorBody } from '@open-lms/contracts';
import { openTestDb, seedOrganisation, type OpenTestDb } from '@open-lms/db/testing';
import { type Principal } from '../../auth/principal.js';
import { as, auditAbout, giveRoleRow, roleRows, seedPrincipal } from '../../__tests__/people.js';

let t: OpenTestDb;
let org: string;
let admin: Principal;

beforeAll(async () => {
  t = await openTestDb();
  org = await seedOrganisation(t.db);
  admin = await seedPrincipal(t, org, 'it_admin');
});

afterAll(async () => {
  await t.close();
});

async function reviewed(id: string, actor = admin) {
  const response = await as(t, actor).get(`/people/${id}`).query({ roleReview: 'true' });
  expect(response.status).toBe(200);
  return response.body.adminGrantReview;
}

const remove = (id: string, review: unknown, actor = admin) =>
  as(t, actor).post(`/people/${id}/roles/remove-admin`).send({ adminGrantReview: review });

it.each(['replaced', 'new'] as const)(
  'leaves both grants alone when the second is %s',
  async (change) => {
    const roles =
      change === 'replaced' ? (['it_admin', 'admin'] as const) : (['it_admin'] as const);
    const { id } = await seedPrincipal(t, org, ...roles);
    const previous = await reviewed(id);
    expect(previous).toEqual({
      itAdmin: expect.any(String),
      admin: change === 'replaced' ? expect.any(String) : null,
    });
    if (change === 'replaced') {
      expect((await as(t, admin).delete(`/people/${id}/roles/admin`)).status).toBe(200);
    }
    expect((await as(t, admin).put(`/people/${id}/roles/admin`)).status).toBe(200);
    const current = await reviewed(id);
    expect(current.admin).not.toBe(previous.admin);
    expect(current.itAdmin).toBe(previous.itAdmin);
    const before = await auditAbout(t, id);

    const stale = await remove(id, previous);
    expect(stale.status).toBe(409);
    expect(ErrorBody.parse(stale.body).error).toMatchObject({
      code: 'conflict',
      details: [{ path: 'body.adminGrantReview' }],
    });
    expect(await reviewed(id)).toEqual(current);
    expect(await auditAbout(t, id)).toHaveLength(before.length);

    const done = await remove(id, current);
    expect(done.status).toBe(200);
    expect(done.body.adminGrantReview).toEqual({ admin: null, itAdmin: null });
    expect(await roleRows(t, id)).toEqual([]);
    const removed = (await auditAbout(t, id)).filter(
      (entry) => entry.requestId === done.headers['x-request-id'],
    );
    expect(removed).toHaveLength(2);
    expect(removed).toEqual(expect.arrayContaining(rolesOfRemoval()));
  },
);

const rolesOfRemoval = () =>
  ['admin', 'it_admin'].map((role) =>
    expect.objectContaining({ action: 'role.removed', actorId: admin.id, details: { role } }),
  );

it('rejects removing all own manual Admin grants together', async () => {
  const both = await seedPrincipal(t, org, 'admin', 'it_admin');
  const current = await reviewed(both.id, both);

  expect((await remove(both.id, current, both)).status).toBe(403);
  expect(await reviewed(both.id, both)).toEqual(current);
  expect(await auditAbout(t, both.id)).toEqual([]);
});

it('does not remove an Admin role that comes from setup', async () => {
  const { id } = await seedPrincipal(t, org, 'admin', 'it_admin');
  await giveRoleRow(t, org, id, 'it_admin', 'bootstrap');
  const current = await reviewed(id);

  expect((await remove(id, current)).status).toBe(200);
  expect(await roleRows(t, id)).toEqual([{ role: 'it_admin', source: 'bootstrap' }]);
});

it('scopes the review to role managers and checks the complete body and person scope', async () => {
  const { id } = await seedPrincipal(t, org, 'admin');
  const manager = await seedPrincipal(t, org, 'manager');
  const otherOrg = await seedOrganisation(t.db);
  const other = await seedPrincipal(t, otherOrg, 'it_admin');
  const current = await reviewed(id);
  const ordinary = await as(t, admin).get(`/people/${id}`);
  expect(ordinary.body).not.toHaveProperty('adminGrantReview');
  expect(await reviewed(id, manager)).toBeUndefined();

  expect((await remove(id, current, manager)).status).toBe(403);
  expect((await remove(id, current, other)).status).toBe(404);
  expect((await remove(id, { admin: current.admin })).status).toBe(400);
  expect(await reviewed(id)).toEqual(current);
  expect(await auditAbout(t, id)).toEqual([]);
});

it('rechecks authorization when the signed-in caller has lost Admin since reviewing', async () => {
  const editor = await seedPrincipal(t, org, 'admin');
  const { id } = await seedPrincipal(t, org, 'admin', 'it_admin');
  const current = await reviewed(id, editor);
  expect((await as(t, admin).delete(`/people/${editor.id}/roles/admin`)).status).toBe(200);

  expect((await remove(id, current, editor)).status).toBe(403);
  expect(await reviewed(id)).toEqual(current);
  expect(await auditAbout(t, id)).toEqual([]);
});
