import request from 'supertest';
import { expect } from 'vitest';
import { attachLibraryPackage, schema, setLibraryItemArchived } from '@open-lms/db';
import { seedCourse, seedModule, storeLibraryPackage, type OpenTestDb } from '@open-lms/db/testing';
import { cmi5 } from '@open-lms/standards';
import { loggedApp } from '../../__tests__/logged-app.js';
import { seedPrincipal } from '../../__tests__/people.js';
import { signedInAs } from '../../__tests__/test-app.js';
import { courseXml } from '../../cmi5/__tests__/cmi5-world.js';
import { SCORM_MANIFEST } from '../../scorm/package/manifest.js';
import { DEFAULT_LIMITS } from '../../scorm/package/limits.js';
import { manifest12 } from '../../scorm/package/__tests__/packages.js';

type Kind = 'scorm' | 'cmi5';
export const bodyOf = (kind: Kind) => `<html><body>Moved ${kind} lesson</body></html>`;
export const PAGE = 'index.html';

const formatOf = (kind: Kind) => {
  if (kind === 'scorm') {
    return {
      kind,
      entries: [
        {
          title: 'SCORM',
          scormVersion: '1.2' as const,
          launchHref: PAGE,
          settings: SCORM_MANIFEST.read(manifest12(), DEFAULT_LIMITS).settings,
          warnings: [],
        },
      ],
    };
  }
  const parsed = cmi5.readCmi5CourseStructure(courseXml(), { maxLength: 20_000 });
  if (!parsed.ok) {
    throw new Error('the cmi5 course of the test cannot be read');
  }
  return { kind, entries: [{ title: 'cmi5', structure: parsed.course, warnings: [] }] };
};

interface Place {
  organisationId: string;
  courseId: string;
  moduleId: string;
  revision: number;
}

/** Puts a package of the library in the course, and then archives it in the library. */
async function packageLesson(db: OpenTestDb['db'], kind: Kind, place: Place) {
  const { organisationId, courseId, moduleId, revision } = place;
  const actor = { organisationId, id: null, requestId: null };
  const storagePrefix = `${kind}/${organisationId}/${crypto.randomUUID()}/`;
  const files = [
    { path: PAGE, pathKey: PAGE, size: Buffer.byteLength(bodyOf(kind)), contentType: 'text/html' },
  ];
  const holder = await storeLibraryPackage(db, actor, {
    title: kind,
    storagePrefix,
    files,
    ...formatOf(kind),
  });
  const result = await attachLibraryPackage(db, actor, {
    libraryItemId: holder.id,
    courseId,
    moduleId,
    revision,
    wasPublished: false,
  });
  if (result.status !== 'attached') {
    throw new Error(`the ${kind} package was not attached: ${result.status}`);
  }
  expect(await setLibraryItemArchived(db, actor, holder.id, true)).toMatchObject({
    archivedAt: expect.anything(),
  });
  return { itemId: result.itemIds[0], holderId: holder.id, key: storagePrefix + PAGE, kind };
}

/** A published course with one SCORM and one cmi5 lesson from the library, and its learner. */
export async function seedPackageCourse(source: OpenTestDb, organisationId: string) {
  const { db } = source;
  const courseId = await seedCourse(db, organisationId, {
    title: 'Portable packages',
    published: false,
    kind: null,
    contentUrl: null,
    completionRule: null,
  });
  const { id: moduleId } = await seedModule(db, { courseId, organisationId });
  const place = { organisationId, courseId, moduleId };
  const lessons = [
    await packageLesson(db, 'scorm', { ...place, revision: 0 }),
    await packageLesson(db, 'cmi5', { ...place, revision: 1 }),
  ];
  const author = await seedPrincipal(source, organisationId, 'author');
  const admin = request(loggedApp({ db, authenticate: signedInAs(author) }).app);
  await admin.post(`/courses/${courseId}/publish`).expect(200);
  const learner = await seedPrincipal(source, organisationId);
  await db.insert(schema.enrolments).values({ organisationId, courseId, userId: learner.id });
  return { courseId, learner, lessons };
}

export type PackageCourse = Awaited<ReturnType<typeof seedPackageCourse>>;
export type PackageLesson = PackageCourse['lessons'][number];
