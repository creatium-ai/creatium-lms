import { eq } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeAll, expect, it } from 'vitest';
import {
  CourseModules,
  ItemLaunchResponse,
  MyOutline,
  UploadedLibraryPackage,
} from '@open-lms/contracts';
import { schema } from '@open-lms/db';
import { openRealPostgres, seedModule, type OpenTestDb } from '@open-lms/db/testing';
import { POSTGRES_URL } from '../../../__tests__/at-once.js';
import { changedIn, everyRow } from '../../../__tests__/every-row.js';
import { localRequest } from '../../../__tests__/local-request.js';
import { seedPrincipal } from '../../../__tests__/people.js';
import { signedInAs, testApp } from '../../../__tests__/test-app.js';
import { registerLibraryPackageAttach } from '../../../routes/library-package-attach.js';
import { registerLibraryPackageUploadRoute } from '../../../routes/library-package-upload.js';
import {
  commit,
  newCourse,
  packageZip,
  sessionOf,
  type PlayerWorld,
} from '../../__tests__/player-world.js';
import { load, openPreviewWorld, preview } from './preview-world.js';

const DONE = { 'cmi.core.lesson_status': 'completed' };
const { attempts, enrolments, scormPackages } = schema;

let w: PlayerWorld;
beforeAll(async () => {
  const real = POSTGRES_URL
    ? await openRealPostgres(POSTGRES_URL, 'library_package_preview')
    : undefined;
  const on = real && { db: real.db as unknown as OpenTestDb['db'], close: real.close };
  w = await openPreviewWorld(undefined, on).catch(async (error: unknown) => {
    await real?.close();
    throw error;
  });
});
afterAll(() => w?.close());

async function reusableDraft() {
  const { db, org, store } = w;
  const principal = await seedPrincipal(w, org, 'author');
  // The library writes are only registered in the test app.
  const { app } = testApp((api) => {
    registerLibraryPackageUploadRoute(api, () => db, store);
    registerLibraryPackageAttach(api, () => db, store);
  }, signedInAs(principal));
  const zip = packageZip();
  const uploaded = await localRequest(
    app,
    'post',
    `/library-items/packages/scorm?key=${crypto.randomUUID()}`,
    zip,
    { 'content-type': 'application/zip', 'content-length': String(zip.length) },
  );
  expect(uploaded.status).toBe(201);
  const { id: libraryItemId } = UploadedLibraryPackage.parse(uploaded.body);
  const courseId = await newCourse(w);
  const { id: moduleId } = await seedModule(db, { courseId, organisationId: org });
  const attached = await request(app)
    .post(`/courses/${courseId}/modules/${moduleId}/library-package`)
    .send({ libraryItemId, revision: 0, wasPublished: false });
  expect(attached.status).toBe(200);
  const [item] = CourseModules.parse(attached.body).modules[0].items;
  const [source] = await db
    .select()
    .from(scormPackages)
    .where(eq(scormPackages.libraryItemId, libraryItemId));
  const [copy] = await db.select().from(scormPackages).where(eq(scormPackages.itemId, item.id));
  expect(copy.id).not.toBe(source.id);
  expect(copy.storagePrefix).toBe(source.storagePrefix);
  return { courseId, itemId: item.id };
}

async function publishedLaunch({ courseId, itemId }: Awaited<ReturnType<typeof reusableDraft>>) {
  expect((await w.author.call('post', `/courses/${courseId}/publish`)).status).toBe(200);
  const learner = await w.actor();
  await w.db.insert(enrolments).values({ organisationId: w.org, courseId, userId: learner.id });
  const opened = await learner.call('post', `/me/courses/${courseId}/items/${itemId}/launch`);
  expect(opened.status).toBe(200);
  const { attempt, scorm } = ItemLaunchResponse.parse(opened.body);
  const { pathname: path, hostname: host } = new URL(scorm?.playerUrl ?? '');
  return { learner, played: { attemptId: attempt.attemptId, path, host, page: 0 } };
}

it('plays one reusable SCORM lesson in the draft preview and after publication', async () => {
  const lesson = await reusableDraft();
  const { courseId, itemId } = lesson;
  const before = await everyRow(w);
  const previewed = await preview(w, courseId, { itemId });
  const draftFile = await load(w, previewed, 'f/index.html');
  expect(draftFile.status).toBe(200);
  expect(draftFile.text).toBe('<html><body>Lesson</body></html>');
  expect((await sessionOf(w, previewed)).status).toBe(200);
  const finishPreview = await commit(w, previewed, 0, DONE, 'finish');
  expect(finishPreview.status).toBe(200);
  expect(finishPreview.body).toMatchObject({ finished: true, completed: false });
  expect(changedIn(before, await everyRow(w))).toEqual([]);

  const { learner, played } = await publishedLaunch(lesson);
  const learnerFile = await load(w, played, 'f/index.html');
  expect(learnerFile.status).toBe(200);
  expect(learnerFile.text).toBe(draftFile.text);
  expect((await sessionOf(w, played)).status).toBe(200);
  const finishLearner = await commit(w, played, 0, DONE, 'finish');
  expect(finishLearner.status).toBe(200);
  expect(finishLearner.body).toMatchObject({ finished: true, completed: true });
  const outline = await learner.call('get', `/me/courses/${courseId}/outline`);
  expect(MyOutline.parse(outline.body)).toMatchObject({ itemCounts: { total: 1, completed: 1 } });
  const [saved] = await w.db.select().from(attempts).where(eq(attempts.id, played.attemptId));
  expect(saved.completedAt).toBeInstanceOf(Date);
});
