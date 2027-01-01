import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { finishCourse } from '../../__tests__/enrolment-rules.js';
import { digest, ltiKey, ltiPolicy, OTHER_LMS } from '../../__tests__/lti-seeds.js';
import { seedCourse } from '../../__tests__/course-seeds.js';
import { auditAbout, seedActor } from '../../__tests__/people.js';
import { openTestDb, seedOrganisation, type OpenTestDb } from '../../__tests__/test-db.js';
import { removeEnrolment } from '../../courses/enrolments.js';
import { linkPersonToSubject } from '../../first-sign-in.js';
import {
  courses,
  enrolments,
  ltiSharedPeople,
  ltiSharedVisits,
  roleAssignments,
  users,
} from '../../schema.js';
import {
  addLtiSharedCourse,
  changeLtiSharedCourse,
  listLtiSharedCourses,
  removeLtiSharedCourse,
} from '../shared-courses.js';
import { resealSharedKey, sharedCourseKey, sharedKeysToReseal } from '../shared-keys.js';
import { scoreArrived, scoreFailed, takeLtiScores } from '../shared-scores.js';
import {
  findLtiVisitor,
  findOpenSharedCourse,
  openLtiVisit,
  spendLtiVisit,
  startLtiVisit,
  type OpenSharedCourse,
} from '../shared-visits.js';

type Admin = Awaited<ReturnType<typeof seedActor>>;
let t: OpenTestDb;
let org: string;
let admin: Admin;
let courseId: string;

beforeAll(async () => {
  t = await openTestDb();
});
afterAll(async () => {
  await t.close();
});
beforeEach(async () => {
  org = await seedOrganisation(t.db);
  admin = await seedActor(t.db, org, 'it_admin');
  courseId = await seedCourse(t.db, org);
});

const add = (more = {}) =>
  addLtiSharedCourse(t.db, admin, ltiPolicy, { name: 'Campus', courseId, key: ltiKey(), ...more });
const change = (id: string, edit: Parameters<typeof changeLtiSharedCourse>[4]) =>
  changeLtiSharedCourse(t.db, admin, ltiPolicy, id, edit);

async function shared(sendScores = false): Promise<OpenSharedCourse> {
  const added = await add();
  if (added.status !== 'saved') {
    throw new Error(added.status);
  }
  await change(added.shared.id, { otherLms: OTHER_LMS, sendScores });
  return (await findOpenSharedCourse(t.db, added.shared.id)) as OpenSharedCourse;
}

const LINE = 'https://campus.example.org/lines/7';
/** One whole way in, after the signature was checked. */
async function comes(course: OpenSharedCourse, subject = 'person-7', more = {}) {
  const [state, browser, token] = [randomUUID(), randomUUID(), randomUUID()].map(digest);
  await startLtiVisit(t.db, course, {
    stateHash: state,
    nonceHash: digest('n'),
    browserHash: browser,
  });
  const spent = await spendLtiVisit(t.db, course.id, { stateHash: state, browserHash: browser });
  const from = { issuer: OTHER_LMS.issuer, subject, lineItem: LINE, ...more };
  const outcome = await openLtiVisit(t.db, course, spent?.id ?? '', { from, tokenHash: token });
  return { outcome, token, visitor: await findLtiVisitor(t.db, token) };
}

describe('a course shared with another LMS', () => {
  it('lets nobody in until the other LMS is filled in', async () => {
    const added = await add();
    expect(added).toMatchObject({ status: 'saved', shared: { issuer: null, sendScores: false } });
    const id = added.status === 'saved' ? added.shared.id : '';
    expect(await findOpenSharedCourse(t.db, id)).toBeUndefined();
    await change(id, { otherLms: OTHER_LMS });
    expect(await findOpenSharedCourse(t.db, id)).toMatchObject({ courseId, ...OTHER_LMS });
  });

  it('is added once when the page sends it twice', async () => {
    const addKey = randomUUID();
    const first = await add({ addKey });
    expect(await add({ addKey })).toEqual(first);
    expect(await listLtiSharedCourses(t.db, org)).toHaveLength(1);
  });

  it('is a published course of the same company', async () => {
    const draft = await seedCourse(t.db, org, { published: false });
    const theirs = await seedCourse(t.db, await seedOrganisation(t.db));
    expect(await add({ courseId: draft })).toEqual({ status: 'not_published' });
    expect(await add({ courseId: theirs })).toEqual({ status: 'not_found' });
  });

  it('is closed while the course is not published, and once it is deleted', async () => {
    const { id } = await shared();
    const set = (values: Partial<typeof courses.$inferInsert>) =>
      t.db.update(courses).set(values).where(eq(courses.id, courseId));
    await set({ published: false });
    expect(await findOpenSharedCourse(t.db, id)).toBeUndefined();
    await set({ published: true });
    expect(await findOpenSharedCourse(t.db, id)).toBeDefined();
    // Deleting a course makes it a draft as well.
    await set({ published: false, deletedAt: new Date() });
    expect(await findOpenSharedCourse(t.db, id)).toBeUndefined();
  });

  it('is changed by nobody without the right, nor from another company', async () => {
    const { id } = await shared();
    const author = await seedActor(t.db, org, 'author');
    const stranger = await seedActor(t.db, await seedOrganisation(t.db), 'it_admin');
    for (const [who, status] of [
      [author, 'not_allowed'],
      [stranger, 'not_found'],
    ] as const) {
      const edit = { name: 'Mine' };
      expect(await changeLtiSharedCourse(t.db, who, ltiPolicy, id, edit)).toEqual({ status });
      expect(await removeLtiSharedCourse(t.db, who, ltiPolicy, id)).toBe(status);
    }
  });

  it('keeps the first of two changes at once', async () => {
    const { id } = await shared();
    const [{ updatedAt }] = await listLtiSharedCourses(t.db, org);
    const was = updatedAt.toISOString();
    expect(await change(id, { name: 'First', was })).toMatchObject({ status: 'saved' });
    expect(await change(id, { name: 'Second', was })).toEqual({ status: 'changed_meanwhile' });
  });

  it('is in the audit log, without the addresses', async () => {
    const { id } = await shared(true);
    await removeLtiSharedCourse(t.db, admin, ltiPolicy, id);
    const records = await auditAbout(t.db, courseId);
    expect(records.map(({ action }) => action)).toEqual([
      'course.shared_with_lms',
      'course.lms_sharing_changed',
      'course.lms_sharing_ended',
    ]);
    expect(JSON.stringify(records)).not.toContain('campus.example.org');
  });
});

describe('somebody who comes from another LMS', () => {
  it('gets an account of their own with the course, and the same one again', async () => {
    const course = await shared();
    const first = await comes(course, 'person-7', { name: 'Asha Rao' });
    expect(first.visitor).toMatchObject({ displayName: 'Asha Rao', onlyCourse: courseId });
    const again = await comes(course);
    expect(again.visitor?.id).toBe(first.visitor?.id);
    const other = await comes(course, 'person-8');
    expect(other.visitor?.id).not.toBe(first.visitor?.id);
    const joined = await t.db.select().from(enrolments).where(eq(enrolments.courseId, courseId));
    expect(joined).toHaveLength(2);
  });

  it('takes a name that comes later, and keeps the one it has', async () => {
    const course = await shared();
    const first = await comes(course);
    expect(first.visitor?.displayName).toBeNull();
    expect((await comes(course, 'person-7', { name: 'Asha Rao' })).visitor).toMatchObject({
      id: first.visitor?.id,
      displayName: 'Asha Rao',
    });
    const again = await comes(course, 'person-7', { name: 'Somebody Else' });
    expect(again.visitor?.displayName).toBe('Asha Rao');
  });

  it('is somebody else once the other LMS is another one', async () => {
    const course = await shared();
    const first = await comes(course);
    const moved = { ...OTHER_LMS, issuer: 'https://elsewhere.example.org' };
    await change(course.id, { otherLms: moved });
    const after = (await findOpenSharedCourse(t.db, course.id)) as OpenSharedCourse;
    const second = await comes(after, 'person-7', { issuer: moved.issuer });
    expect(second.visitor?.id).not.toBe(first.visitor?.id);
  });

  it('is not tied to a sign-in with the same email, even if an admin gave them one', async () => {
    const { visitor } = await comes(await shared());
    const email = `${randomUUID()}@example.org`;
    await t.db
      .update(users)
      .set({ email })
      .where(eq(users.id, visitor?.id ?? ''));
    await linkPersonToSubject(t.db, { subject: 'sign-in-1', email }).catch(() => undefined);
    const [row] = await t.db
      .select()
      .from(users)
      .where(eq(users.id, visitor?.id ?? ''));
    expect(row.externalId).toBeNull();
  });

  it('comes in once with each state, in time, and from the browser that began', async () => {
    const course = await shared();
    const hashes = { stateHash: digest('s'), nonceHash: digest('n'), browserHash: digest('b') };
    await startLtiVisit(t.db, course, hashes);
    const spend = (over = {}, id = course.id) => spendLtiVisit(t.db, id, { ...hashes, ...over });
    expect(await spend({ browserHash: digest('other') })).toBeUndefined();
    expect(await spend({}, (await shared()).id)).toBeUndefined();
    expect(await spend()).toBeDefined();
    expect(await spend()).toBeUndefined();
    const late = { ...hashes, stateHash: digest('late') };
    await startLtiVisit(t.db, course, late);
    await t.db
      .update(ltiSharedVisits)
      .set({ expiresAt: new Date(Date.now() - 1000) })
      .where(eq(ltiSharedVisits.stateHash, late.stateHash));
    expect(await spend(late)).toBeUndefined();
  });

  it('is out at once when the shared course is removed or set up anew', async () => {
    const course = await shared();
    const first = await comes(course);
    await change(course.id, { name: 'Campus 2' });
    expect(await findLtiVisitor(t.db, first.token)).toBeDefined();
    await change(course.id, { otherLms: { ...OTHER_LMS, clientId: 'new' } });
    expect(await findLtiVisitor(t.db, first.token)).toBeUndefined();
    const second = await comes(course);
    await removeLtiSharedCourse(t.db, admin, ltiPolicy, course.id);
    expect(await findLtiVisitor(t.db, second.token)).toBeUndefined();
    const [kept] = await t.db
      .select()
      .from(enrolments)
      .where(eq(enrolments.userId, first.visitor?.id ?? ''));
    expect(kept).toBeDefined();
  });

  it('stays out while the account is turned off, and when the time is over', async () => {
    const course = await shared();
    const { token, visitor } = await comes(course);
    const them = eq(users.id, visitor?.id ?? '');
    await t.db.update(users).set({ status: 'deactivated', deactivatedAt: new Date() }).where(them);
    expect(await findLtiVisitor(t.db, token)).toBeUndefined();
    expect((await comes(course)).outcome).toBe('deactivated');
    await t.db.update(users).set({ status: 'active', deactivatedAt: null }).where(them);
    await t.db.update(ltiSharedVisits).set({ expiresAt: new Date(Date.now() - 1000) });
    expect(await findLtiVisitor(t.db, token)).toBeUndefined();
  });

  it('does not get a course back that an admin took away', async () => {
    const course = await shared();
    const { visitor } = await comes(course);
    const userId = visitor?.id ?? '';
    await removeEnrolment(t.db, { organisationId: org, courseId, userId });
    await comes(course);
    const [row] = await t.db.select().from(enrolments).where(eq(enrolments.userId, userId));
    expect(row.removedAt).not.toBeNull();
  });
});

describe('a score for the other LMS', () => {
  const mine = async () => (await takeLtiScores(t.db)).filter((one) => one.courseId === courseId);
  const again = () => t.db.update(ltiSharedPeople).set({ scoreAfter: null });

  it('is due once the person finished, and once for each thing they did', async () => {
    const course = await shared(true);
    const { visitor } = await comes(course);
    expect(await mine()).toEqual([]);
    const who = { organisationId: org, userId: visitor?.id ?? '', courseId };
    await finishCourse(t.db, who);
    const [due] = await mine();
    expect(due).toMatchObject({ subject: 'person-7', lineItem: LINE, clientId: 'our-client' });
    expect(await mine()).toEqual([]);
    await scoreArrived(t.db, due);
    expect(await mine()).toEqual([]);
    await finishCourse(t.db, who, { completedAt: new Date(Date.now() + 1000) });
    expect(await mine()).toHaveLength(1);
  });

  it('is not sent unless the admin chose it, and then also for who came before', async () => {
    const silent = await shared();
    const { visitor } = await comes(silent);
    await finishCourse(t.db, { organisationId: org, userId: visitor?.id ?? '', courseId });
    expect(await mine()).toEqual([]);
    await change(silent.id, { sendScores: true });
    expect(await mine()).toHaveLength(1);
  });

  it('waits longer after each failure', async () => {
    const course = await shared(true);
    const { visitor } = await comes(course);
    await finishCourse(t.db, { organisationId: org, userId: visitor?.id ?? '', courseId });
    const [due] = await mine();
    const wait = async () => {
      await scoreFailed(t.db, due);
      const [row] = await t.db.select().from(ltiSharedPeople).where(eq(ltiSharedPeople.id, due.id));
      return (row.scoreAfter?.getTime() ?? 0) - Date.now();
    };
    const first = await wait();
    expect(await wait()).toBeGreaterThan(first);
    expect(await mine()).toEqual([]);
    await again();
    expect(await mine()).toHaveLength(1);
  });
});

describe('our key for a shared course', () => {
  it('is its own, and is no longer shown once the sharing ended', async () => {
    const key = { ...ltiKey(), publicJwk: { kty: 'RSA', n: 'one' } };
    const added = await add({ key });
    const id = added.status === 'saved' ? added.shared.id : '';
    expect(await sharedCourseKey(t.db, id)).toEqual(key.publicJwk);
    expect(JSON.stringify(added)).not.toContain(key.sealedPrivateKey);
    await removeLtiSharedCourse(t.db, admin, ltiPolicy, id);
    expect(await sharedCourseKey(t.db, id)).toBeUndefined();
  });

  it('is sealed anew without looking changed to an admin who has it open', async () => {
    const key = { ...ltiKey(), sealedPrivateKey: 'v1.old.x' };
    const added = await add({ key });
    const mine = async () =>
      (await sharedKeysToReseal(t.db, 'v1.new.')).filter(({ kid }) => kid === key.kid);
    const [before] = await mine();
    await resealSharedKey(t.db, before, 'v1.new.x');
    expect(await mine()).toEqual([]);
    const [now] = await listLtiSharedCourses(t.db, org);
    expect({ status: 'saved', shared: now }).toEqual(added);
  });
});

it('gives no role, whatever the other LMS says', async () => {
  const { visitor } = await comes(await shared());
  const held = await t.db
    .select()
    .from(roleAssignments)
    .where(eq(roleAssignments.userId, visitor?.id ?? ''));
  expect(held).toEqual([]);
});
