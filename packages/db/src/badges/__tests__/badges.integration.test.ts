import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { seedCourse } from '../../__tests__/course-seeds.js';
import { seedPath } from '../../__tests__/learning-paths.js';
import { auditAbout, seedActor } from '../../__tests__/people.js';
import {
  openTestDb,
  seedOrganisation,
  seedPerson,
  type OpenTestDb,
} from '../../__tests__/test-db.js';
import { type PeopleActor } from '../../people/types.js';
import { createBadge, deleteBadge } from '../change.js';
import { listMyBadges } from '../mine.js';
import { giveBadge, listBadgePeople, takeBadgeBack } from '../people.js';
import { findBadge, listBadges } from '../read.js';
import { LIMIT, madeBadge, newBadge, RULES, save } from './seeds.js';

let t: OpenTestDb;
let admin: PeopleActor;
let org: string;

beforeAll(async () => {
  t = await openTestDb();
});
afterAll(() => t.close());
beforeEach(async () => {
  org = await seedOrganisation(t.db);
  admin = await seedActor(t.db, org, 'it_admin');
});

const refused = (reason: string) => ({ ok: false, refused: reason });
const give = (badgeId: string, userId: string, who = admin) =>
  giveBadge(t.db, who, RULES, { badgeId, userId });
const takeBack = (badgeId: string, userId: string) =>
  takeBadgeBack(t.db, admin, RULES, { badgeId, userId });
const remove = (id: string, revision = 0) => deleteBadge(t.db, admin, RULES, { id, revision });
const mine = (userId: string) => listMyBadges(t.db, { organisationId: org, userId });
const holders = async (badgeId: string) =>
  (await listBadgePeople(t.db, { organisationId: org, badgeId }, { limit: 10 })).people;

describe('a badge', () => {
  it('names what gives it, as it is called now', async () => {
    const course = await seedCourse(t.db, org, { title: 'First aid at work' });
    const path = await seedPath(t.db, org, [course], 'Safety');
    await madeBadge(t.db, admin);
    await madeBadge(t.db, admin, { goal: { kind: 'course', id: course } });
    await madeBadge(t.db, admin, { goal: { kind: 'path', id: path } });
    expect((await listBadges(t.db, org)).map(({ goal }) => goal)).toEqual([
      { kind: 'hand' },
      { kind: 'course', id: course, title: 'First aid at work' },
      { kind: 'path', id: path, title: 'Safety' },
    ]);
  });

  it('is made once for one key, and refused when the same key asks for another', async () => {
    const asked = newBadge();
    const first = await createBadge(t.db, admin, RULES, asked);
    expect(await createBadge(t.db, admin, RULES, asked)).toEqual(first);
    const other = await createBadge(t.db, admin, RULES, { ...asked, name: 'Other' });
    expect(other).toEqual(refused('made_otherwise'));
    expect(await listBadges(t.db, org)).toHaveLength(1);
  });

  it('is refused over the limit, and for someone who may not', async () => {
    for (let at = 0; at < LIMIT; at++) {
      await madeBadge(t.db, admin);
    }
    expect(await createBadge(t.db, admin, RULES, newBadge())).toEqual(refused('too_many'));
    const manager = await seedActor(t.db, await seedOrganisation(t.db), 'manager');
    expect(await createBadge(t.db, manager, RULES, newBadge())).toEqual(refused('not_allowed'));
  });

  it('is not given for a course or a path of another company', async () => {
    const other = await seedOrganisation(t.db);
    const course = await seedCourse(t.db, other);
    const path = await seedPath(t.db, other, [course]);
    for (const goal of [
      { kind: 'course', id: course },
      { kind: 'path', id: path },
    ] as const) {
      expect(await createBadge(t.db, admin, RULES, newBadge({ goal }))).toEqual(refused('no_goal'));
    }
    expect(await listBadges(t.db, org)).toEqual([]);
  });

  it('is changed once, and not over a change the sender has not seen', async () => {
    const badge = await madeBadge(t.db, admin);
    expect(await save(t.db, admin, badge, {})).toEqual({ ok: true, badge });
    const course = await seedCourse(t.db, org);
    const goal = { kind: 'course', id: course } as const;
    const saved = await save(t.db, admin, badge, { name: 'Aid', active: false, goal });
    expect(saved).toMatchObject({ ok: true, badge: { name: 'Aid', active: false, revision: 1 } });
    expect(await save(t.db, admin, badge, { name: 'Late' })).toEqual(refused('changed'));
    expect((await auditAbout(t.db, badge.id)).at(-1)).toMatchObject({
      action: 'badge.changed',
      details: { changed: ['name', 'active', 'goal'] },
    });
  });

  it('is deleted only while nobody was ever given it', async () => {
    const unused = await madeBadge(t.db, admin);
    expect(await remove(unused.id, 4)).toEqual(refused('changed'));
    expect(await remove(unused.id)).toEqual({ ok: true });
    expect(await findBadge(t.db, org, unused.id)).toBeUndefined();
    expect((await auditAbout(t.db, unused.id)).at(-1)).toMatchObject({
      action: 'badge.deleted',
      details: { name: 'First aid' },
    });
    const used = await madeBadge(t.db, admin);
    await give(used.id, admin.id);
    await takeBack(used.id, admin.id);
    expect(await remove(used.id)).toEqual(refused('given'));
  });
});

describe('giving a badge by hand', () => {
  it('gives it once, records who did, and can be undone', async () => {
    const person = await seedPerson(t.db, org);
    const badge = await madeBadge(t.db, admin);
    expect(await give(badge.id, person)).toEqual({ ok: true });
    expect(await give(badge.id, person)).toEqual({ ok: true });
    expect(await mine(person)).toMatchObject([{ name: 'First aid', shape: 'shield' }]);
    expect(await holders(badge.id)).toMatchObject([{ id: person, byHand: true }]);
    expect((await findBadge(t.db, org, badge.id))?.people).toBe(1);
    expect(await takeBack(badge.id, person)).toEqual({ ok: true });
    expect(await takeBack(badge.id, person)).toEqual({ ok: true });
    expect(await mine(person)).toEqual([]);
    expect(await holders(badge.id)).toEqual([]);
    expect(await auditAbout(t.db, person)).toMatchObject([
      { action: 'badge.given', actorId: admin.id, details: { badgeId: badge.id } },
      { action: 'badge.taken_back', actorId: admin.id, details: { badgeId: badge.id } },
    ]);
  });

  it('is refused for a badge that is off, and for somebody who cannot get it', async () => {
    const person = await seedPerson(t.db, org);
    const stranger = await seedPerson(t.db, await seedOrganisation(t.db));
    const badge = await madeBadge(t.db, admin);
    expect(await give(badge.id, stranger)).toEqual(refused('no_person'));
    const left = await seedPerson(t.db, org, { status: 'deactivated', deactivatedAt: new Date() });
    expect(await give(badge.id, left)).toEqual(refused('no_person'));
    await save(t.db, admin, badge, { active: false });
    expect(await give(badge.id, person)).toEqual(refused('inactive'));
  });

  it('never reaches the badge of another company', async () => {
    const other = await seedActor(t.db, await seedOrganisation(t.db), 'it_admin');
    const badge = await madeBadge(t.db, admin);
    expect(await give(badge.id, other.id, other)).toEqual(refused('not_found'));
    expect(await findBadge(t.db, other.organisationId, badge.id)).toBeUndefined();
    await give(badge.id, admin.id);
    const whom = { badgeId: badge.id, userId: admin.id };
    expect(await takeBadgeBack(t.db, other, RULES, whom)).toEqual(refused('not_found'));
    expect(await holders(badge.id)).toHaveLength(1);
    expect(await takeBack(crypto.randomUUID(), admin.id)).toEqual(refused('not_found'));
    expect(await takeBack(badge.id, other.id)).toEqual(refused('no_person'));
    const asked = { organisationId: other.organisationId, userId: admin.id };
    expect(await listMyBadges(t.db, asked)).toEqual([]);
  });
});
