import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { getDomainJoinSettings, updateDomainJoinSettings } from '../domain-join-settings.js';
import { organisations, roleAssignments, signInServices } from '../schema.js';
import { pageOf } from './audit-log.js';
import { auditAbout, policy, seedActor } from './people.js';
import { openTestDb, type OpenTestDb } from './test-db.js';

let t: OpenTestDb;
beforeAll(async () => {
  t = await openTestDb();
});
afterAll(() => t.close());

const empty = { version: 0, enabled: false, domains: [] };
let serial = 0;
async function company(slug: string | null = 'school-' + ++serial) {
  const { db } = t;
  const [{ id }] = await db.insert(organisations).values({ name: 'School', slug }).returning();
  const admin = await seedActor(db, id, 'it_admin');
  const save = (domains: string[], version = 0, enabled = true) =>
    updateDomainJoinSettings(db, admin, policy('roles'), { domains, version, enabled });
  const read = () => getDomainJoinSettings(db, id);
  return { id, admin, save, read };
}

it('starts off and records only the actor, switch and count once per change', async () => {
  const { id, admin, read, save } = await company();
  expect(await read()).toEqual({ ...empty, canJoin: true });
  const domains = ['example.test', 'jobs.example.test'];
  expect((await save(domains)).status).toBe('updated');
  expect(await read()).toEqual({ version: 1, enabled: true, domains, canJoin: true });
  expect((await save([...domains].reverse(), 1)).status).toBe('updated');
  const page = await pageOf(t.db, id);
  expect(page.events).toMatchObject([
    {
      action: 'organisation.domain_join_changed',
      subject: { type: 'organisation', id },
      details: { enabled: 'yes', domains: '2' },
    },
  ]);
  expect(await auditAbout(t.db, id)).toMatchObject([
    { actorId: admin.id, requestId: admin.requestId },
  ]);
});

it('serializes competing edits, refuses stale changes and never overwrites another company', async () => {
  const a = await company();
  const b = await company();
  const attempts = await Promise.all([a.save(['x.test']), a.save(['y.test'])]);
  expect(attempts.map((r) => r.status).sort()).toEqual(['conflict', 'updated']);
  const saved = await a.read();
  expect(saved.version).toBe(1);
  expect((await b.save(['extra.test', ...saved.domains])).status).toBe('taken');
  expect(await b.read()).toEqual({ ...empty, canJoin: true });
  expect(await auditAbout(t.db, b.id)).toEqual([]);
  expect((await a.save(saved.domains, 1, false)).status).toBe('updated');
  expect((await b.save(saved.domains)).status).toBe('taken');
  expect((await a.save([], 2, false)).status).toBe('updated');
  expect((await b.save(saved.domains)).status).toBe('updated');
});

it('allows only one of two companies to claim the same name, even with concurrent proof', async () => {
  const a = await company();
  const b = await company();
  const attempts = await Promise.all([a.save(['mine.test']), b.save(['mine.test'])]);
  expect(attempts.map((r) => r.status).sort()).toEqual(['taken', 'updated']);
  expect([(await a.read()).enabled, (await b.read()).enabled].sort()).toEqual([false, true]);
});

it('rechecks admin access and company eligibility under lock', async () => {
  const a = await company();
  await t.db.delete(roleAssignments).where(eq(roleAssignments.userId, a.admin.id));
  // Revoke the actor before consulting the company's current state.
  await t.db.update(organisations).set({ closedAt: new Date() }).where(eq(organisations.id, a.id));
  expect((await a.save(['empty.test'])).status).toBe('not_allowed');
  expect(await auditAbout(t.db, a.id)).toEqual([]);
  const b = await company(null);
  expect((await b.read()).canJoin).toBe(false);
  expect((await b.save(['incomplete.test'])).status).toBe('unavailable');
  const c = await company();
  expect((await c.save(['local.test'])).status).toBe('updated');
  await t.db.insert(signInServices).values({ organisationId: c.id, alias: 'local-sso' });
  expect((await c.read()).canJoin).toBe(false);
  expect((await c.save(['more.test'], 1)).status).toBe('unavailable');
  expect((await c.save([], 1, false)).status).toBe('updated');
});
