import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { listJobRoles, saveJobRole } from '../job-roles.js';
import { auditEvents, jobRoles, learnerProfiles, roleAssignments } from '../schema.js';
import { openTestDb, seedOrganisation, seedPerson, type OpenTestDb } from './test-db.js';

let t: OpenTestDb;

beforeAll(async () => {
  t = await openTestDb();
});
afterAll(async () => t.close());

async function company() {
  const organisationId = await seedOrganisation(t.db);
  return { organisationId, id: await seedPerson(t.db, organisationId), requestId: 'job-test' };
}

describe('job titles', () => {
  it('creates two and renames one without changing assignments or learner profiles', async () => {
    const actor = await company();
    const { organisationId, id } = actor;
    const learner = await seedPerson(t.db, organisationId);
    await t.db.insert(roleAssignments).values([
      { userId: id, organisationId, role: 'admin' },
      { userId: learner, organisationId, role: 'learner' },
    ]);
    const before = await t.db.select().from(roleAssignments);
    const first = await saveJobRole(t.db, actor, 'Designer');
    if ('refused' in first) {
      throw new Error(first.refused);
    }
    await t.db
      .insert(learnerProfiles)
      .values({ organisationId, userId: learner, jobRoleId: first.id });
    const second = await saveJobRole(t.db, actor, 'Editor');
    const renamed = await saveJobRole(t.db, actor, 'Artist', first);
    expect(renamed).toEqual({ ...first, name: 'Artist' });
    expect(await listJobRoles(t.db, organisationId, 25)).toEqual({
      items: [
        { ...renamed, skillCount: 0, peopleCount: 1 },
        { ...second, skillCount: 0, peopleCount: 0 },
      ],
      next: null,
    });
    expect(await t.db.select().from(roleAssignments)).toEqual(before);
    expect(await t.db.select().from(learnerProfiles)).toMatchObject([
      { userId: learner, jobRoleId: first.id },
    ]);
    await saveJobRole(t.db, actor, 'Artist', { id: first.id, name: 'Artist' });
    const logs = await t.db.select().from(auditEvents);
    expect(
      logs
        .filter((event) => event.organisationId === organisationId)
        .map((event) => event.action)
        .sort(),
    ).toEqual(['job_role.created', 'job_role.created', 'job_role.renamed']);
  });

  it('returns the saved title on a retry after a lost response and audits the rename once', async () => {
    const actor = await company();
    const job = await saveJobRole(t.db, actor, 'Writer');
    if ('refused' in job) {
      throw new Error(job.refused);
    }
    const renamed = await saveJobRole(t.db, actor, 'Editor', job);
    expect(renamed).toEqual({ ...job, name: 'Editor' });
    expect(await saveJobRole(t.db, actor, 'Editor', job)).toEqual(renamed);
    const logs = await t.db.select().from(auditEvents);
    expect(
      logs.filter((event) => event.targetId === job.id && event.action === 'job_role.renamed'),
    ).toHaveLength(1);
  });

  it('rejects a second admin’s stale edit without overwriting or recording another rename', async () => {
    const actor = await company();
    const other = { ...actor, id: await seedPerson(t.db, actor.organisationId) };
    const job = await saveJobRole(t.db, actor, 'Writer');
    if ('refused' in job) {
      throw new Error(job.refused);
    }
    await saveJobRole(t.db, actor, 'Editor', job);
    expect(await saveJobRole(t.db, other, 'Designer', job)).toEqual({ refused: 'changed' });
    expect((await listJobRoles(t.db, actor.organisationId, 25)).items).toEqual([
      { ...job, name: 'Editor', skillCount: 0, peopleCount: 0 },
    ]);
    const logs = await t.db.select().from(auditEvents);
    expect(
      logs.filter((event) => event.targetId === job.id && event.action === 'job_role.renamed'),
    ).toHaveLength(1);
  });

  it('pages only this company and refuses renames across companies or of synced titles', async () => {
    const actor = await company();
    const other = await company();
    const { organisationId } = actor;
    const [synced] = await t.db
      .insert(jobRoles)
      .values({ organisationId, name: 'Analyst', source: 'hr' })
      .returning();
    await saveJobRole(t.db, actor, 'Writer');
    await saveJobRole(t.db, other, 'Writer');
    const page = await listJobRoles(t.db, organisationId, 1);
    expect(page.items).toEqual([
      { id: synced.id, name: 'Analyst', manual: false, skillCount: 0, peopleCount: 0 },
    ]);
    expect(page.next).toBeTruthy();
    expect(await listJobRoles(t.db, organisationId, 1, page.next!)).toMatchObject({
      items: [{ name: 'Writer' }],
      next: null,
    });
    expect(await saveJobRole(t.db, other, synced.name, synced)).toEqual({ refused: 'not_found' });
    expect(await saveJobRole(t.db, actor, synced.name, synced)).toEqual({ refused: 'synced' });
    expect(await saveJobRole(t.db, other, 'New', synced)).toEqual({ refused: 'not_found' });
    expect(await saveJobRole(t.db, actor, 'New', synced)).toEqual({ refused: 'synced' });
    expect((await listJobRoles(t.db, other.organisationId, 25)).items).toMatchObject([
      { name: 'Writer' },
    ]);
  });

  it('refuses duplicate names on create and rename without changing the original', async () => {
    const actor = await company();
    await saveJobRole(t.db, actor, 'Analyst');
    const job = await saveJobRole(t.db, actor, 'Editor');
    if ('refused' in job) {
      throw new Error(job.refused);
    }
    for (const previous of [undefined, job]) {
      expect(await saveJobRole(t.db, actor, 'ANALYST', previous)).toEqual({
        refused: 'name_taken',
      });
    }
    expect(
      (await listJobRoles(t.db, actor.organisationId, 25)).items.map((item) => item.name),
    ).toEqual(['Analyst', 'Editor']);
  });
});
