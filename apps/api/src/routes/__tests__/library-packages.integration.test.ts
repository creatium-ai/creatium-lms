import {
  CourseModules,
  ItemLaunchResponse,
  LibraryList,
  PackagesStatusResponse,
  UploadedLibraryPackage,
} from '@open-lms/contracts';
import { schema } from '@open-lms/db';
import { seedModule } from '@open-lms/db/testing';
import { afterEach, expect, it } from 'vitest';
import { openWorld, type World } from '../../__tests__/world.js';
import { cmi5Zip } from '../../cmi5/__tests__/cmi5-world.js';
import {
  newCourse,
  openPlayerWorld,
  packageZip,
  type PlayerWorld,
} from '../../scorm/__tests__/player-world.js';
import { FOLDER, manifest12 } from '../../scorm/package/__tests__/packages.js';
import { libraryPackagesOn } from '../library-packages.js';

const ZIPS = { scorm: packageZip, cmi5: cmi5Zip };
type Kind = keyof typeof ZIPS;
const KINDS = Object.keys(ZIPS) as Kind[];

let world: World | undefined;
afterEach(() => world?.close());

async function open(libraryPackages?: boolean): Promise<PlayerWorld> {
  const opened = await openPlayerWorld(undefined, undefined, { libraryPackages });
  world = opened;
  return opened;
}

const uploadTo = ({ author }: PlayerWorld, kind: Kind, zip = ZIPS[kind]()) =>
  author.upload(
    `/library-items/packages/${kind}?key=${crypto.randomUUID()}`,
    zip,
    undefined,
    'post',
  );

async function attach(w: PlayerWorld, libraryItemId: string) {
  const courseId = await newCourse(w);
  const { id } = await seedModule(w.db, { courseId, organisationId: w.org });
  const path = `/courses/${courseId}/modules/${id}/library-package`;
  const body = { libraryItemId, revision: 0, wasPublished: false };
  return { courseId, moduleId: id, answer: await w.author.call('post', path, body) };
}

async function openLesson(w: PlayerWorld, courseId: string, itemId: string) {
  expect((await w.author.call('post', `/courses/${courseId}/publish`)).status).toBe(200);
  const learner = await w.actor();
  await w.db
    .insert(schema.enrolments)
    .values({ organisationId: w.org, userId: learner.id, courseId });
  const opened = await learner.call('post', `/me/courses/${courseId}/items/${itemId}/launch`);
  expect(opened.status).toBe(200);
  return ItemLaunchResponse.parse(opened.body);
}

const statusOf = async (w: World) => {
  const author = await w.actor(['author']);
  return PackagesStatusResponse.parse((await author.call('get', '/packages/status')).body);
};

it.each([
  [{}, false],
  [{ LIBRARY_PACKAGES: 'false' }, false],
  [{ LIBRARY_PACKAGES: 'TRUE' }, false],
  [{ LIBRARY_PACKAGES: 'true' }, true],
])('reads %j as %s', (env, on) => {
  expect(libraryPackagesOn(env)).toBe(on);
});

it('takes no package for the library until the server turns it on', async () => {
  const off = await open();
  expect(await statusOf(off)).toEqual({ configured: true, library: false });
  expect((await uploadTo(off, 'scorm')).status).toBe(404);
  expect((await attach(off, crypto.randomUUID())).answer.status).toBe(404);
  const listed = await off.author.call('get', '/library-items');
  expect(LibraryList.parse(listed.body).items).toEqual([]);
});

it('does not offer it on a server that cannot play packages', async () => {
  world = await openWorld({ libraryPackages: true });
  expect(await statusOf(world)).toEqual({ configured: false, library: false });
});

it('keeps a library SCORM folder and loose lesson together in the selected module', async () => {
  const on = await open(true);
  const zip = packageZip(
    [{ name: 'two.html', data: 'Lesson two' }],
    manifest12('index.html', FOLDER),
  );
  const uploaded = await uploadTo(on, 'scorm', zip);
  expect(uploaded.status).toBe(201);
  const { id } = UploadedLibraryPackage.parse(uploaded.body);
  const { courseId, moduleId, answer } = await attach(on, id);
  expect(answer.status).toBe(200);

  const saved = await on.author.call('get', `/courses/${courseId}/modules`);
  expect(saved.status).toBe(200);
  expect(CourseModules.parse(saved.body).modules).toMatchObject([
    {
      id: moduleId,
      items: [
        { title: 'Fire safety basics', content: { kind: 'scorm' } },
        { title: 'Two', content: { kind: 'scorm' } },
      ],
    },
  ]);
});

it.each(KINDS)('uploads one %s package, adds it to two courses and opens both', async (kind) => {
  const on = await open(true);
  expect(await statusOf(on)).toEqual({ configured: true, library: true });

  const uploaded = await uploadTo(on, kind);
  expect(uploaded.status).toBe(201);
  const { id } = UploadedLibraryPackage.parse(uploaded.body);

  const attempts = new Set<string>();
  for (const { courseId, answer } of [await attach(on, id), await attach(on, id)]) {
    expect(answer.status).toBe(200);
    const [{ items }] = CourseModules.parse(answer.body).modules;
    expect(items).toMatchObject([{ content: { kind } }]);
    attempts.add((await openLesson(on, courseId, items[0].id)).attempt.attemptId);
  }
  expect(attempts.size).toBe(2);

  const listed = await on.author.call('get', '/library-items');
  expect(LibraryList.parse(listed.body).items).toMatchObject([{ id, usedInCourses: 2 }]);
});
