import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { CourseModules, ErrorBody } from '@open-lms/contracts';
import { schema } from '@open-lms/db';
import { eq } from 'drizzle-orm';
import { cmi5Zip } from '../../cmi5/__tests__/cmi5-world.js';
import {
  newCourse,
  openPlayerWorld,
  packageZip,
  type PlayerWorld,
} from '../../scorm/__tests__/player-world.js';
import { type Actor } from '../../__tests__/world.js';

// Two people have the page of one lesson open, and each sends a package in its place.

const PAGE = { title: 'Page', content: { kind: 'link', url: 'https://example.test/page' } };

const { scormPackages } = schema;

let w: PlayerWorld;
let ann: Actor;
let ben: Actor;
beforeAll(async () => {
  w = await openPlayerWorld();
  ann = w.author;
  ben = await w.actor(['author']);
});
afterAll(() => w.close());

const modulesOf = async (courseId: string) =>
  CourseModules.parse((await ann.call('get', `/courses/${courseId}/modules`)).body);
/** What the page of the place shows. */
const shown = async (courseId: string) => {
  const { modules } = await modulesOf(courseId);
  return modules[0].items[0].package?.id ?? 'none';
};

async function aLesson() {
  const courseId = await newCourse(w);
  const modules = [{ title: 'Practice', items: [PAGE] }];
  const saved = await ann.call('put', `/courses/${courseId}/modules`, { revision: 0, modules });
  const [{ items }] = CourseModules.parse(saved.body).modules;
  return { courseId, at: `/courses/${courseId}/items/${items[0].id}` };
}
async function aWholeCourse() {
  const courseId = await newCourse(w);
  return { courseId, at: `/courses/${courseId}` };
}

const send = (who: Actor, at: string, seen?: string, kind: 'scorm' | 'cmi5' = 'scorm') => {
  const query = seen === undefined ? '' : `?seenPackage=${seen}`;
  const zip = kind === 'scorm' ? packageZip() : cmi5Zip();
  return who.upload(`${at}/${kind}-package${query}`, zip);
};
const filesOf = (courseId: string) =>
  [...w.store.objects.keys()].filter((key) => key.includes(courseId));

async function onlyItem() {
  const created = await ann.call('post', '/courses', PAGE);
  const { id: courseId } = created.body as { id: string };
  return { courseId, at: `/courses/${courseId}/items/${courseId}` };
}

it.each(['scorm', 'cmi5'] as const)(
  'requires review before replacing a whole %s course published during the upload',
  async (kind) => {
    const { courseId, at } = await aWholeCourse();
    expect((await send(ann, at, undefined, kind)).status).toBe(201);
    const seen = await shown(courseId);
    const files = filesOf(courseId);
    const path = `${at}/${kind}-package?seenPackage=${seen}&wasPublished=`;
    const zip = kind === 'scorm' ? packageZip() : cmi5Zip();
    const put = w.store.put.bind(w.store);
    const storing = vi.spyOn(w.store, 'put').mockImplementationOnce(async (...args) => {
      expect((await ben.call('post', `${at}/publish`)).status).toBe(200);
      return put(...args);
    });
    try {
      const late = await ann.upload(`${path}false`, zip);
      expect(late.status).toBe(409);
      expect(ErrorBody.parse(late.body).error).toMatchObject({
        code: 'conflict',
        details: [{ path: 'wasPublished' }],
      });
      expect(await shown(courseId)).toBe(seen);
      expect(filesOf(courseId)).toEqual(files);
    } finally {
      storing.mockRestore();
    }
    expect((await ann.upload(`${path}true`, zip)).status).toBe(201);
    expect(await shown(courseId)).not.toBe(seen);
  },
);

describe.each([
  ['a whole course', aWholeCourse],
  ['a module lesson', aLesson],
  ['the only lesson', onlyItem],
])('replacing %s', (_what, make) => {
  it('distinguishes a draft from an omitted publication state on a live course', async () => {
    const { courseId, at } = await make();
    expect((await send(ann, at)).status).toBe(201);
    const seen = await shown(courseId);
    expect((await ben.call('post', `/courses/${courseId}/publish`)).status).toBe(200);
    const path = `${at}/scorm-package?seenPackage=${seen}&wasPublished=false`;
    const refused = await ann.upload(path, packageZip());
    expect(refused.status).toBe(409);
    expect(ErrorBody.parse(refused.body).error.details).toMatchObject([{ path: 'wasPublished' }]);
    expect((await send(ann, at, seen)).status).toBe(201);
  });

  it.each(['scorm', 'cmi5'] as const)(
    'reports the changed %s package first if the other author also publishes during storage',
    async (kind) => {
      const { courseId, at } = await make();
      expect((await send(ann, at, undefined, kind)).status).toBe(201);
      const seen = await shown(courseId);
      const zip = kind === 'scorm' ? packageZip() : cmi5Zip();
      const put = w.store.put.bind(w.store);
      let saved: CourseModules | undefined;
      const files = filesOf(courseId);
      const storing = vi.spyOn(w.store, 'put').mockImplementationOnce(async (...args) => {
        expect((await send(ben, at, seen, kind)).status).toBe(201);
        expect((await ben.call('post', `/courses/${courseId}/publish`)).status).toBe(200);
        saved = await modulesOf(courseId);
        // Other files in Ann's upload can be in flight while this one waits.
        const winner = await shown(courseId);
        expect(winner).not.toBe(seen);
        files.push(...filesOf(courseId).filter((key) => key.includes(winner)));
        return put(...args);
      });
      try {
        const late = await ann.upload(
          `${at}/${kind}-package?seenPackage=${seen}&wasPublished=false`,
          zip,
        );
        expect(late.status).toBe(409);
        expect(ErrorBody.parse(late.body).error).toMatchObject({
          code: 'conflict',
          details: [{ path: 'package' }],
        });
        expect(await modulesOf(courseId)).toEqual(saved);
        expect(filesOf(courseId)).toEqual(files);
      } finally {
        storing.mockRestore();
      }
    },
  );
});

describe.each([
  ['a lesson', aLesson],
  ['a whole course', aWholeCourse],
])('the package of %s', (_what, make) => {
  it('that somebody else replaced is not replaced from the page before', async () => {
    const { courseId, at } = await make();
    expect((await send(ann, at)).status).toBe(201);
    const seen = await shown(courseId);
    expect((await send(ben, at, seen)).status).toBe(201);
    const [now, files] = [await modulesOf(courseId), filesOf(courseId)];

    for (const kind of ['scorm', 'cmi5'] as const) {
      const late = await send(ann, at, seen, kind);
      expect(late.status).toBe(409);
      expect(ErrorBody.parse(late.body).error).toMatchObject({
        code: 'conflict',
        message: 'Someone else changed this package, so nothing was saved',
        details: [{ path: 'package' }],
      });
    }
    expect(await modulesOf(courseId)).toEqual(now);
    expect(filesOf(courseId)).toEqual(files);

    expect((await send(ann, at, await shown(courseId))).status).toBe(201);
  });

  it('is taken as ever from a page that does not say what it shows', async () => {
    const { at } = await make();
    await send(ann, at);
    await send(ben, at);
    expect((await send(ann, at)).status).toBe(201);
  });

  it('is the same one when the address is written in capitals', async () => {
    const { courseId, at } = await make();
    await send(ann, at);
    const capitals = at.replace(/[0-9a-f-]{36}/g, (id) => id.toUpperCase());
    const seen = (await shown(courseId)).toUpperCase();
    expect((await send(ben, capitals, seen)).status).toBe(201);
  });

  it('can be sent again by the one whose answer got lost', async () => {
    const { courseId, at } = await make();
    await send(ann, at);
    const seen = await shown(courseId);
    expect((await send(ben, at, seen)).status).toBe(201);
    expect((await send(ben, at, seen)).status).toBe(201);
  });

  it('is refused before the file is taken in, whatever the file is', async () => {
    const { courseId, at } = await make();
    await send(ann, at);
    const seen = await shown(courseId);
    await send(ben, at, seen);
    const late = await ann.upload(`${at}/scorm-package?seenPackage=${seen}`, Buffer.from('no zip'));
    expect(late.status).toBe(409);
  });

  it('is also compared at the end, as an upload takes minutes', async () => {
    const { courseId, at } = await make();
    await send(ann, at);
    const seen = await shown(courseId);
    const { put } = w.store;
    let first: unknown;
    w.store.put = async (...file) => {
      w.store.put = put;
      first = (await send(ben, at, seen)).status;
      return put.apply(w.store, file);
    };
    const late = await send(ann, at, seen);
    expect([first, late.status]).toEqual([201, 409]);
    const rows = await w.db
      .select()
      .from(scormPackages)
      .where(eq(scormPackages.courseId, courseId));
    expect(rows).toHaveLength(2);
    const isListed = (key: string) => rows.some(({ id }) => key.includes(id));
    expect(filesOf(courseId).filter((key) => !isListed(key))).toEqual([]);
  });
});

it('a lesson that was removed meanwhile is no longer there, whoever changed its package', async () => {
  const { courseId, at } = await aLesson();
  await send(ann, at);
  const seen = await shown(courseId);
  await send(ben, at, seen);
  const { revision, modules } = await modulesOf(courseId);
  const empty = modules.map(({ id, title }) => ({ id, title, items: [] }));
  await ben.call('put', `/courses/${courseId}/modules`, { revision, modules: empty });

  const late = await send(ann, at, seen);
  expect(late.status).toBe(404);
  expect(ErrorBody.parse(late.body).error.message).toBe(
    'There is no such module or item in this course',
  );
});

it('a page that showed another type of lesson is told, too', async () => {
  const { courseId, at } = await aLesson();
  const seen = await shown(courseId);
  expect(seen).toBe('none');
  await send(ben, at, seen);
  expect((await send(ann, at, seen)).status).toBe(409);
});

it('an unknown word for what was seen is a mistake, and nothing is taken in', async () => {
  const { courseId, at } = await aLesson();
  expect((await send(ann, at, 'old')).status).toBe(400);
  expect(filesOf(courseId)).toEqual([]);
});
