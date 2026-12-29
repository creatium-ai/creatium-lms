import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { seedCourse } from '../../__tests__/course-seeds.js';
import { enrolmentOf, rulesVersion, seedRule, standing } from '../../__tests__/enrolment-rules.js';
import { seedGroup, seedMember } from '../../__tests__/groups.js';
import { onPath, seedAssignment, seedPath } from '../../__tests__/learning-paths.js';
import { auditAbout, seedActor } from '../../__tests__/people.js';
import {
  openTestDb,
  seedOrganisation,
  seedPerson,
  type OpenTestDb,
} from '../../__tests__/test-db.js';
import { type AuditActor } from '../../audit.js';
import { enrol } from '../../courses/index.js';
import { groupMembers, users } from '../../schema.js';
import {
  changeScimGroup,
  findGroupToChange,
  followDirectory,
  updateGroupByHand,
} from '../index.js';

let t: OpenTestDb;
let actor: AuditActor;
let organisationId: string;
let userId: string;
let groupId: string;
let courseId: string;
const path = '/North/Staff';
let clock = 0;
/** Applies a list; each comes from a token a second newer than the one before. */
const visit = (...paths: string[]) => visitAt(++clock, ...paths);
const visitAt = (second: number, ...paths: string[]) =>
  followDirectory(
    t.db,
    { organisationId, id: userId },
    { paths, issuedAt: new Date(second * 1000) },
  );
const edit = (directoryPath: string | null, was: string | null = path) =>
  updateGroupByHand(t.db, actor, groupId, { directoryPath, was: { directoryPath: was } });
const members = () => t.db.select().from(groupMembers).where(eq(groupMembers.userId, userId));
const here = () => ({ organisationId, groupId, userId });

beforeAll(async () => {
  t = await openTestDb();
});
afterAll(() => t.close());
beforeEach(async () => {
  organisationId = await seedOrganisation(t.db);
  actor = await seedActor(t.db, organisationId, 'admin');
  userId = await seedPerson(t.db, organisationId, { status: 'active' });
  groupId = await seedGroup(t.db, organisationId, { directoryPath: path });
  courseId = await seedCourse(t.db, organisationId);
  await seedRule(t.db, organisationId, courseId, { kind: 'group', groupId });
});

it('applies the group rule and path and restores progress without replacing a direct course', async () => {
  const direct = await seedCourse(t.db, organisationId);
  const extra = await seedCourse(t.db, organisationId);
  await enrol(t.db, { organisationId, userId, courseId: direct });
  const track = await seedPath(t.db, organisationId, [direct, extra]);
  await seedAssignment(t.db, organisationId, track, { kind: 'group', groupId });
  await visit('/North', '/north/staff', '/North/Staff/Leads');
  expect(await members()).toEqual([]);
  await visit(path, path);
  const first = await enrolmentOf(t.db, userId, courseId);
  expect(first).toMatchObject({ byHand: false, removedAt: null });
  expect(await onPath(t.db, track)).toEqual([userId]);
  expect(await standing(t.db, extra)).toEqual([userId]);
  await visit();
  expect(await onPath(t.db, track)).toEqual([]);
  expect(await standing(t.db, courseId)).toEqual([]);
  expect(await standing(t.db, extra)).toEqual([]);
  expect(await standing(t.db, direct)).toEqual([userId]);
  await visit(path);
  expect(await enrolmentOf(t.db, userId, courseId)).toMatchObject({
    id: first.id,
    removedAt: null,
  });
});

it('leaves other writers alone in both directions, including another directory feed', async () => {
  const scim = { ...actor, type: 'scim_token' as const, id: crypto.randomUUID() };
  const replace = (ids: string[]) =>
    changeScimGroup(t.db, scim, groupId, { members: [{ op: 'replace', ids }] });
  await visit(path);
  await replace([userId]);
  expect((await replace([])).memberIds).toEqual([userId]);
  await replace([userId]);
  await seedMember(t.db, here());
  await seedMember(t.db, here(), { source: 'directory', sourceId: '' });
  await visit('/Elsewhere');
  expect((await members()).map((m) => m.source).sort()).toEqual(['directory', 'manual', 'scim']);
  expect(await standing(t.db, courseId)).toEqual([userId]);
});

it('opens no transaction and writes nothing when the list says what is there already', async () => {
  await visit(path);
  const before = await members();
  expect(before).toMatchObject([{ source: 'directory', groupId }]);
  const version = await rulesVersion(t.db, organisationId);
  const transaction = vi.spyOn(t.db, 'transaction');
  try {
    await visit(path);
    expect(transaction).not.toHaveBeenCalled();
  } finally {
    transaction.mockRestore();
  }
  expect(await members()).toEqual(before);
  expect(await rulesVersion(t.db, organisationId)).toBe(version);
  expect(await auditAbout(t.db, groupId)).toMatchObject([
    { action: 'group.members_added', actorId: null, details: { people: '1' } },
  ]);
});

it('keeps a link on rename and retry, and withdraws its rows immediately on replacement and unlink', async () => {
  await visit(path);
  await updateGroupByHand(t.db, actor, groupId, { name: 'New name' });
  await edit(path, null);
  expect(await standing(t.db, courseId)).toEqual([userId]);
  const changed = await edit('/New');
  expect(changed).toMatchObject({ ok: true, group: { directoryPath: '/New', memberCount: 0 } });
  expect(await standing(t.db, courseId)).toEqual([]);
  await visit(path);
  expect(await members()).toEqual([]);
  await visit('/New');
  await seedMember(t.db, here());
  expect(await edit(null, '/New')).toMatchObject({
    group: { memberCount: 1, directoryPath: null },
  });
  expect(await members()).toMatchObject([{ source: 'manual' }]);
  expect(await standing(t.db, courseId)).toEqual([userId]);
});

it('compares paths exactly, and a refused edit never withdraws members', async () => {
  await visit(path);
  await seedGroup(t.db, organisationId, { directoryPath: '/Taken' });
  expect(await edit('/Taken')).toEqual({ ok: false, refused: 'directory_path_taken' });
  expect(await edit(null, path + ' ')).toMatchObject({ refused: 'changed_meanwhile' });
  expect(await findGroupToChange(t.db, organisationId, groupId)).toMatchObject({
    directoryPath: path,
    memberCount: 1,
  });
});

it('reads the link again when an admin removes it just before the lock', async () => {
  const begin = t.db.transaction.bind(t.db);
  const transaction = vi.spyOn(t.db, 'transaction').mockImplementationOnce(async (change) => {
    await edit(null);
    return begin(change);
  });
  try {
    await visit(path);
  } finally {
    transaction.mockRestore();
  }
  expect(await members()).toEqual([]);
  expect(await standing(t.db, courseId)).toEqual([]);
});

it('rolls back membership, enrollment and link changes if the audit cannot be saved', async () => {
  await visit(path);
  await t.db.execute(sql`alter table audit_events add constraint broken_check
    check (action <> 'group.updated') not valid`);
  try {
    await expect(edit(null)).rejects.toThrow();
  } finally {
    await t.db.execute(sql`alter table audit_events drop constraint broken_check`);
  }
  expect(await findGroupToChange(t.db, organisationId, groupId)).toMatchObject({
    directoryPath: path,
  });
  expect(await standing(t.db, courseId)).toEqual([userId]);
});

it('keeps a course given by hand after the rule and affects only the person who left', async () => {
  const other = await seedPerson(t.db, organisationId, { status: 'active' });
  await visit(path);
  await followDirectory(
    t.db,
    { organisationId, id: other },
    { paths: [path], issuedAt: new Date() },
  );
  await enrol(t.db, { organisationId, courseId, userId });
  await visit();
  expect(await members()).toEqual([]);
  expect(await standing(t.db, courseId)).toEqual([other, userId].sort());
  await edit(null);
  expect(await standing(t.db, courseId)).toEqual([userId]);
});

it('applies a list of 500 and writes each membership once for two identical requests', async () => {
  const paths = Array.from({ length: 499 }, (_, i) => '/Area/' + i);
  await t.db.execute(sql`insert into groups (organisation_id, name, directory_path)
    select ${organisationId}, 'Bulk area ' || n, '/Area/' || n from generate_series(0, 498) n`);
  await Promise.all([visitAt(1, path, ...paths), visitAt(1, ...paths, path)]);
  expect(await members()).toHaveLength(500);
  expect(await auditAbout(t.db, groupId)).toHaveLength(1);
  await visit();
  expect(await members()).toEqual([]);
  expect(await standing(t.db, courseId)).toEqual([]);
});

it('never touches an unlinked group even when an existing feed uses the same source', async () => {
  const unlinked = await seedGroup(t.db, organisationId);
  await seedMember(
    t.db,
    { ...here(), groupId: unlinked },
    { source: 'directory', sourceId: 'keycloak' },
  );
  await visit();
  expect(await members()).toMatchObject([{ groupId: unlinked }]);
});

it('ignores a token older than the one applied last, in both directions', async () => {
  await visitAt(200, path);
  expect(await visitAt(100)).toBe(true);
  expect(await members()).toHaveLength(1);
  await visitAt(300);
  await visitAt(200, path);
  expect(await members()).toEqual([]);
  await visitAt(300, path);
  expect(await standing(t.db, courseId)).toEqual([userId]);
});

it('leaves a deactivated person and the time their details changed alone', async () => {
  const row = async () =>
    (await t.db.select().from(users).where(eq(users.id, userId))).map(
      ({ updatedAt, directoryGroupsAt }) => ({ updatedAt, directoryGroupsAt }),
    )[0];
  const { updatedAt } = await row();
  await visitAt(100, path);
  expect(await row()).toEqual({ updatedAt, directoryGroupsAt: new Date(100_000) });
  await t.db
    .update(users)
    .set({ status: 'deactivated', deactivatedAt: new Date() })
    .where(eq(users.id, userId));
  expect(await visitAt(200)).toBe(true);
  expect(await members()).toHaveLength(1);
});
