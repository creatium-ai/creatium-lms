import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { seedCourse } from '../../__tests__/course-seeds.js';
import {
  applyAll,
  dropRule,
  enrolmentOf,
  finishCourse,
  joinGroup,
  joinUnit,
  leaveGroup,
  leaveUnit,
  seedRule,
  standing,
} from '../../__tests__/enrolment-rules.js';
import { seedGroup } from '../../__tests__/groups.js';
import {
  awardsOf,
  expiresIn,
  giveCertificates,
  renew,
  renewalsOf,
} from '../../__tests__/renewal-seeds.js';
import {
  openTestDb,
  seedOrganisation,
  seedPerson,
  seedUnit,
  type OpenTestDb,
} from '../../__tests__/test-db.js';
import { confirmCompletion, launchCourse, removeEnrolment } from '../../courses/index.js';
import { ownCompletedCertificate } from '../../courses/certificate-download.js';
import { enrolments } from '../../schema.js';

const NOTHING = { enrolled: 0, restored: 0, removed: 0 };

let t: OpenTestDb;
let org: string;
let course: string;
let done: string;
let begun: string;

beforeAll(async () => {
  t = await openTestDb();
});
afterAll(async () => {
  await t.close();
});
beforeEach(async () => {
  org = await seedOrganisation(t.db);
  course = await seedCourse(t.db, org);
  done = await seedPerson(t.db, org, { status: 'active' });
  begun = await seedPerson(t.db, org, { status: 'active' });
});

const at = (userId: string) => ({ organisationId: org, userId });
const held = (userId = done, courseId = course) => ({ organisationId: org, userId, courseId });
const both = async (each: (userId: string) => Promise<unknown>) => {
  await each(done);
  await each(begun);
};

interface Way {
  give: () => Promise<void>;
  end: () => Promise<void>;
}

// What gives the course to both, and how that ends for them.
const WAYS: Record<string, () => Promise<Way>> = {
  'they leave the team': async () => {
    const unit = await seedUnit(t.db, org);
    await seedRule(t.db, org, course, { kind: 'unit', orgUnitId: unit });
    return {
      give: () => both((userId) => joinUnit(t.db, at(userId), unit)),
      end: () => both((userId) => leaveUnit(t.db, userId, unit)),
    };
  },
  'they leave the group': async () => {
    const group = await seedGroup(t.db, org);
    await seedRule(t.db, org, course, { kind: 'group', groupId: group });
    return {
      give: () => both((userId) => joinGroup(t.db, at(userId), group)),
      end: () => both((userId) => leaveGroup(t.db, userId, group)),
    };
  },
  'the course is assigned to everyone no more': async () => {
    let rule = '';
    return {
      give: async () => {
        rule = await seedRule(t.db, org, course, { kind: 'organisation' });
      },
      end: () => dropRule(t.db, rule),
    };
  },
  'it follows another course no more': async () => {
    const first = await seedCourse(t.db, org);
    await both((userId) => finishCourse(t.db, held(userId, first)));
    let rule = '';
    return {
      give: async () => {
        rule = await seedRule(t.db, org, course, { kind: 'course', afterCourseId: first });
      },
      end: () => dropRule(t.db, rule),
    };
  },
};

describe.each(Object.keys(WAYS))('when %s', (name) => {
  it('who finished keeps the course, and who did not loses it until it is given again', async () => {
    const way = await WAYS[name]();
    await way.give();
    await finishCourse(t.db, held());
    const before = await enrolmentOf(t.db, done, course);
    const open = await enrolmentOf(t.db, begun, course);

    await way.end();

    expect(await standing(t.db, course)).toEqual([done]);
    expect(await enrolmentOf(t.db, done, course)).toEqual(before);
    expect(await applyAll(t.db, org)).toEqual(NOTHING);

    await way.give();

    expect(await standing(t.db, course)).toEqual([done, begun].sort());
    expect(await enrolmentOf(t.db, done, course)).toEqual(before);
    expect(await enrolmentOf(t.db, begun, course)).toMatchObject({ id: open.id, removedAt: null });
  });
});

/** Someone who finished the course, which gives certificates, and then left the group. */
async function leftWithCertificate(whileThere: () => Promise<unknown> = async () => {}) {
  const group = await seedGroup(t.db, org);
  await seedRule(t.db, org, course, { kind: 'group', groupId: group });
  await joinGroup(t.db, at(done), group);
  const { id } = await enrolmentOf(t.db, done, course);
  const who = { ...held(), id };
  await giveCertificates(t.db, who);
  await take();
  await expiresIn(t.db, who, 20);
  await whileThere();
  await leaveGroup(t.db, done, group);
  return { who, group };
}

async function take() {
  const launched = await launchCourse(t.db, held());
  const attemptId = 'attempt' in launched ? launched.attempt.id : launched.status;
  expect(await confirmCompletion(t.db, { ...held(), attemptId })).toMatchObject({ status: 'ok' });
}

describe('a finished course that nobody assigns any more', () => {
  it('keeps its certificate, with nothing to renew until it is given again', async () => {
    const { who, group } = await leftWithCertificate();
    expect(await ownCompletedCertificate(t.db, held())).toMatchObject({ assigned: false });
    expect(await renew(t.db, who)).toEqual({ status: 'not_assigned' });
    expect(await renewalsOf(t.db, who)).toEqual([]);

    await joinGroup(t.db, at(done), group);

    expect(await ownCompletedCertificate(t.db, held())).toMatchObject({ assigned: true });
    expect(await renew(t.db, who)).toMatchObject({ status: 'started' });
  });

  it('can be finished again by who was renewing, for the new certificate', async () => {
    const { who } = await leftWithCertificate(async () => {
      const { id } = await enrolmentOf(t.db, done, course);
      expect(await renew(t.db, { ...held(), id })).toMatchObject({ status: 'started' });
    });
    // Not finished this time, the record and the certificate are still those from before.
    const [first] = await awardsOf(t.db, who);
    expect(await ownCompletedCertificate(t.db, held())).toMatchObject({ certificateId: first.id });
    expect((await enrolmentOf(t.db, done, course)).completedAt).toBeInstanceOf(Date);

    await take();

    const awards = await awardsOf(t.db, who);
    expect(awards).toHaveLength(2);
    expect(await ownCompletedCertificate(t.db, held())).toMatchObject({
      certificateId: awards[1].id,
    });
  });

  it('can still be taken from one person by hand', async () => {
    await leftWithCertificate();
    expect(await removeEnrolment(t.db, held())).toMatchObject({ status: 'removed', changed: true });
    expect(await standing(t.db, course)).toEqual([]);
    expect(await ownCompletedCertificate(t.db, held())).toBeNull();
    expect(await applyAll(t.db, org)).toEqual(NOTHING);
  });

  it('keeps a course that everybody with it gets, until it is taken away by hand', async () => {
    const beside = await seedCourse(t.db, org);
    await seedRule(t.db, org, beside, { kind: 'course', afterCourseId: course, onEnrolled: true });
    await leftWithCertificate();
    expect(await standing(t.db, beside)).toEqual([done]);

    await removeEnrolment(t.db, held());

    expect(await standing(t.db, beside)).toEqual([]);
  });

  it('is kept as well when somebody marked it as completed', async () => {
    const rule = await seedRule(t.db, org, course, { kind: 'organisation' });
    await t.db
      .update(enrolments)
      .set({
        completedAt: new Date(),
        completedDay: '2026-12-08',
        completedReason: 'Attended the class on site',
      })
      .where(eq(enrolments.userId, done));
    await dropRule(t.db, rule);
    expect(await standing(t.db, course)).toEqual([done]);
  });
});
