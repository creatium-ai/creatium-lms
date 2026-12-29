import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';
import { nameParties } from '../audit-log/parties.js';
import { deleteJobRole } from '../job-delete.js';
import {
  auditEvents,
  jobRoles,
  learnerProfiles,
  learnerSkillLevels,
  roleSkillTargets,
} from '../schema.js';
import {
  openTestDb,
  seedJobRole,
  seedOrganisation,
  seedPerson,
  seedSkill,
  type OpenTestDb,
} from './test-db.js';

let t: OpenTestDb;
let organisationId: string;
let actor: { organisationId: string; id: string; requestId: null };

beforeAll(async () => {
  t = await openTestDb();
});
afterAll(() => t.close());
beforeEach(async () => {
  organisationId = await seedOrganisation(t.db);
  actor = { organisationId, id: await seedPerson(t.db, organisationId), requestId: null };
});

const kept = async () => {
  const rows = await t.db
    .select()
    .from(jobRoles)
    .where(eq(jobRoles.organisationId, organisationId));
  return rows.map(({ id }) => id).sort();
};
const recorded = () =>
  t.db.select().from(auditEvents).where(eq(auditEvents.organisationId, organisationId));

it('takes the title and its targets only, and the log keeps its name', async () => {
  const { db } = t;
  const [gone, other] = [
    await seedJobRole(db, organisationId, 'Dock worker'),
    await seedJobRole(db, organisationId),
  ];
  const skillId = await seedSkill(db, organisationId);
  const target = { organisationId, skillId, targetLevel: 3 };
  await db.insert(roleSkillTargets).values([
    { ...target, jobRoleId: gone },
    { ...target, jobRoleId: other },
  ]);
  const level = { organisationId, userId: actor.id, skillId, level: 2, source: 'manual' as const };
  await db.insert(learnerSkillLevels).values(level);
  expect(await deleteJobRole(db, actor, gone)).toEqual({ deleted: true });
  expect(await kept()).toEqual([other]);
  const targets = await db
    .select()
    .from(roleSkillTargets)
    .where(eq(roleSkillTargets.organisationId, organisationId));
  expect(targets).toMatchObject([{ jobRoleId: other }]);
  const levels = await db
    .select()
    .from(learnerSkillLevels)
    .where(eq(learnerSkillLevels.organisationId, organisationId));
  expect(levels).toMatchObject([level]);
  const about = { action: 'job_role.deleted', targetId: gone, details: { name: 'Dock worker' } };
  expect(await recorded()).toMatchObject([about]);
  const party = { type: 'job_role', id: gone };
  const nameOf = await db.transaction((tx) => nameParties(tx, organisationId, [party]));
  expect(nameOf('job_role', gone)).toMatchObject({ name: 'Dock worker', status: 'deleted' });
  expect(await deleteJobRole(db, actor, gone)).toEqual({ refused: 'not_found' });
});

it('is refused while someone has it, also when they are deactivated', async () => {
  const { db } = t;
  const job = await seedJobRole(db, organisationId);
  const away = await seedPerson(db, organisationId, {
    status: 'deactivated',
    deactivatedAt: new Date(),
  });
  const has = [actor.id, away].map((userId) => ({ organisationId, userId, jobRoleId: job }));
  await db.insert(learnerProfiles).values(has);
  expect(await deleteJobRole(db, actor, job)).toEqual({ refused: 'in_use', people: 2 });
  await db
    .update(learnerProfiles)
    .set({ jobRoleId: null })
    .where(eq(learnerProfiles.userId, actor.id));
  expect(await deleteJobRole(db, actor, job)).toEqual({ refused: 'in_use', people: 1 });
  expect(await kept()).toEqual([job]);
  expect(await recorded()).toEqual([]);
});

it('leaves a synced title and one of another company alone', async () => {
  const { db } = t;
  const [synced] = await db
    .insert(jobRoles)
    .values({ organisationId, name: 'Analyst', source: 'hr' })
    .returning();
  expect(await deleteJobRole(db, actor, synced.id)).toEqual({ refused: 'synced' });
  const elsewhere = await seedOrganisation(db);
  const theirs = await seedJobRole(db, elsewhere);
  expect(await deleteJobRole(db, actor, theirs)).toEqual({ refused: 'not_found' });
  expect(await kept()).toEqual([synced.id]);
  expect(await db.select().from(jobRoles).where(eq(jobRoles.id, theirs))).toHaveLength(1);
});
