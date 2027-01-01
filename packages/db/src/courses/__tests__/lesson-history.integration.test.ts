import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { hideItem, seedInModules } from '../../__tests__/course-item-seeds.js';
import { seedEnrolment } from '../../__tests__/course-seeds.js';
import { seedItem, seedModule } from '../../__tests__/module-seeds.js';
import {
  openTestDb,
  seedOrganisation,
  seedUnit,
  type OpenTestDb,
} from '../../__tests__/test-db.js';
import { attempts, courses, orgUnitMembers } from '../../schema.js';
import { wholeOrganisation } from '../../unit-scope.js';
import { launchItem } from '../items/launch.js';
import { lessonHistory } from '../lesson-history.js';
import { confirmCompletion } from '../progress.js';

let t: OpenTestDb;
let organisationId: string;

beforeAll(async () => {
  t = await openTestDb();
  organisationId = await seedOrganisation(t.db);
});
afterAll(async () => {
  await t.close();
});

describe('lesson history', () => {
  it('keeps the first visit, the latest activity and the finish of each current lesson', async () => {
    const who = await seedInModules(t.db, organisationId, [
      { title: 'Intro' },
      { title: 'Practice' },
      { title: 'Old' },
    ]);
    const [first, second, old] = who.items;
    const next = await seedModule(t.db, who, 1);
    const last = await seedItem(t.db, next, 0, { title: 'Review' });
    const open = async (itemId: string) => {
      const result = await launchItem(t.db, { ...who, itemId });
      if (result.status !== 'launched') {
        throw new Error(result.status);
      }
      return result.attempt;
    };
    const practice = await open(second);
    const intro = await open(first);
    const finished = await confirmCompletion(t.db, { ...who, attemptId: intro.id });
    if (finished.status !== 'ok') {
      throw new Error(finished.status);
    }
    expect(finished.attempt.completedAt).toBeInstanceOf(Date);
    const startedAt = new Date('2024-01-01T09:00:00Z');
    await t.db.update(attempts).set({ startedAt }).where(eq(attempts.id, intro.id));
    const again = await open(first);
    await hideItem(t.db, old);
    const scope = wholeOrganisation(organisationId);
    expect(await lessonHistory(t.db, { ...who, scope })).toEqual([
      {
        id: first,
        title: 'Intro',
        attempt: {
          startedAt,
          lastActivityAt: again.lastActivityAt,
          completedAt: finished.attempt.completedAt,
        },
        mark: null,
      },
      {
        id: second,
        title: 'Practice',
        attempt: {
          startedAt: practice.startedAt,
          lastActivityAt: practice.lastActivityAt,
          completedAt: null,
        },
        mark: null,
      },
      { id: last, title: 'Review', attempt: null, mark: null },
    ]);
  });

  it('returns an empty list when all lessons are removed, even with a course attempt', async () => {
    const who = await seedInModules(t.db, organisationId, [{}]);
    await launchItem(t.db, { ...who, itemId: who.items[0] });
    await hideItem(t.db, who.items[0]);
    expect(await lessonHistory(t.db, { ...who, scope: wholeOrganisation(organisationId) })).toEqual(
      [],
    );
  });

  it('uses the course attempt only for a standalone lesson', async () => {
    const who = await seedEnrolment(t.db, organisationId, { title: 'Tour' });
    const request = { ...who, scope: wholeOrganisation(organisationId) };
    const lesson = { id: who.courseId, title: 'Tour' };
    expect(await lessonHistory(t.db, request)).toEqual([{ ...lesson, attempt: null, mark: null }]);
    await launchItem(t.db, { ...who, itemId: who.courseId });
    expect(await lessonHistory(t.db, request)).toMatchObject([
      { ...lesson, attempt: { startedAt: expect.any(Date), completedAt: null } },
    ]);
  });

  it('requires a visible enrollment in this company and a course that still exists', async () => {
    const who = await seedInModules(t.db, organisationId, [{}]);
    const orgUnitId = await seedUnit(t.db, organisationId);
    const scope = { organisationId, units: [orgUnitId] };
    const read = () => lessonHistory(t.db, { ...who, scope });
    expect(await read()).toBeUndefined();
    await t.db.insert(orgUnitMembers).values({ organisationId, orgUnitId, userId: who.userId });
    expect(await read()).toHaveLength(1);
    const other = wholeOrganisation(await seedOrganisation(t.db));
    expect(await lessonHistory(t.db, { ...who, scope: other })).toBeUndefined();
    await t.db
      .update(courses)
      .set({ published: false, deletedAt: new Date() })
      .where(eq(courses.id, who.courseId));
    expect(await read()).toBeUndefined();
  });
});
