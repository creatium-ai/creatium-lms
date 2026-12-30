import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, expect, it } from 'vitest';
import {
  ItemLaunchResponse,
  LibraryItem,
  UploadedCmi5Item,
  UploadedScormItem,
} from '@open-lms/contracts';
import { schema } from '@open-lms/db';
import { seedLibraryItem, seedModule } from '@open-lms/db/testing';
import { cmi5Zip, COMPLETED, start } from '../../cmi5/__tests__/cmi5-world.js';
import {
  commit,
  newCourse,
  openPlayerWorld,
  packageZip,
  sessionOf,
  type PlayerWorld,
} from '../../scorm/__tests__/player-world.js';

type Kind = 'scorm' | 'cmi5';
let world: PlayerWorld;
beforeAll(async () => {
  world = await openPlayerWorld();
});
afterAll(() => world.close());

async function attached(kind: Kind) {
  const { author, db, org } = world;
  const courseId = await newCourse(world);
  const { id: moduleId } = await seedModule(db, { courseId, organisationId: org });
  const path = `/courses/${courseId}/modules/${moduleId}/${kind}-package`;
  const bytes = kind === 'scorm' ? packageZip() : cmi5Zip();
  const uploaded = await author.upload(path, bytes, undefined, 'post');
  expect(uploaded.status).toBe(201);
  const shape = kind === 'scorm' ? UploadedScormItem : UploadedCmi5Item;
  const { itemId } = shape.parse(uploaded.body);

  // Reusable attachment has no production endpoint yet. Seed its link on a playable copy.
  const libraryItemId = await seedLibraryItem(db, org, {
    title: 'Archived during study',
    kind,
    contentUrl: null,
    completionRule: 'content_reports',
  });
  await db
    .update(schema.courseItems)
    .set({ libraryItemId })
    .where(eq(schema.courseItems.id, itemId));
  expect((await author.call('post', `/courses/${courseId}/publish`)).status).toBe(200);
  return { courseId, itemId, libraryItemId };
}

async function begin(kind: Kind, { courseId, itemId }: Awaited<ReturnType<typeof attached>>) {
  const learner = await world.actor();
  await world.db
    .insert(schema.enrolments)
    .values({ organisationId: world.org, userId: learner.id, courseId });
  if (kind === 'cmi5') {
    const au = await start(world, { courseId, learner, itemId });
    expect((await au.post(au.says('initialized'))).status).toBe(200);
    return { learner, finish: () => au.post(au.says('completed', COMPLETED)) };
  }
  const response = await learner.call('post', `/me/courses/${courseId}/items/${itemId}/launch`);
  expect(response.status).toBe(200);
  const { attempt, scorm } = ItemLaunchResponse.parse(response.body);
  const { hostname: host, pathname: path } = new URL(scorm?.playerUrl ?? '');
  const playing = { attemptId: attempt.attemptId, host, path, page: 0 };
  expect((await sessionOf(world, playing)).status).toBe(200);
  return {
    learner,
    finish: () => commit(world, playing, 0, { 'cmi.core.lesson_status': 'completed' }),
  };
}

it.each(['scorm', 'cmi5'] as const)(
  'keeps existing and new %s sessions open after the library item is archived',
  async (kind) => {
    const lesson = await attached(kind);
    const active = await begin(kind, lesson);
    const archived = await world.author.call(
      'post',
      `/library-items/${lesson.libraryItemId}/archive`,
    );
    expect(archived.status).toBe(200);
    expect(LibraryItem.parse(archived.body)).toMatchObject({
      archivedAt: expect.any(String),
      usedInCourses: 1,
    });

    expect((await active.finish()).status).toBe(200);
    const fresh = await begin(kind, lesson);
    const url = `/me/courses/${lesson.courseId}/outline`;
    for (const [session, completed] of [
      [active, 1],
      [fresh, 0],
    ] as const) {
      const outline = await session.learner.call('get', url);
      expect(outline.status).toBe(200);
      expect(outline.body).toMatchObject({ itemCounts: { completed } });
    }
  },
);
