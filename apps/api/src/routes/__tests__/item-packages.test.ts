import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import {
  CourseModules,
  ErrorBody,
  MAX_MODULE_ITEMS,
  MyOutline,
  SavedPage,
  UploadedCmi5Item,
  UploadedScormItem,
} from '@open-lms/contracts';
import { schema } from '@open-lms/db';
import { cmi5Zip } from '../../cmi5/__tests__/cmi5-world.js';
import { manifest12, SECOND_SCO } from '../../scorm/package/__tests__/packages.js';
import {
  openPlayerWorld,
  packageZip,
  type PlayerWorld,
} from '../../scorm/__tests__/player-world.js';

const LINK = { kind: 'link', url: 'https://example.test/page' };
const NOWHERE = '0b8f6a0e-6a55-4d0e-9d55-0d0f5f8f6a01';

let w: PlayerWorld;
beforeAll(async () => {
  w = await openPlayerWorld();
});
afterAll(() => w.close());

const codeOf = (res: { body: unknown }) => ErrorBody.parse(res.body).error.code;
const keysOf = (courseId: string) =>
  [...w.store.objects.keys()].filter((key) => key.includes(courseId));
const add = (courseId: string, moduleId: string, zip = packageZip(), as = w.author) =>
  as.upload(`/courses/${courseId}/modules/${moduleId}/scorm-package`, zip, undefined, 'post');
const replace = (courseId: string, itemId: string, zip = packageZip()) =>
  w.author.upload(`/courses/${courseId}/items/${itemId}/scorm-package`, zip);

async function newCourse(content?: object): Promise<string> {
  const res = await w.author.call('post', '/courses', { title: 'Safety', content });
  return (res.body as { id: string }).id;
}

async function divided() {
  const courseId = await newCourse();
  const items = [{ title: 'Page', content: LINK }];
  const modules = [{ title: 'Practice', items }];
  const res = await w.author.call('put', `/courses/${courseId}/modules`, { revision: 0, modules });
  const [module] = CourseModules.parse(res.body).modules;
  return { courseId, moduleId: module.id, itemId: module.items[0].id };
}

/** Publish while storage is in progress so an early check before unpacking cannot pass. */
async function checkPublicationRace(
  courseId: string,
  send: (wasPublished: boolean) => Promise<{ status: number; body: unknown }>,
) {
  const path = `/courses/${courseId}/modules`;
  const before = await w.author.call('get', path);
  const original = keysOf(courseId);
  const publisher = await w.actor(['author']);
  const put = w.store.put.bind(w.store);
  const store = vi.spyOn(w.store, 'put').mockImplementationOnce(async (...args) => {
    expect((await publisher.call('post', `/courses/${courseId}/publish`)).status).toBe(200);
    return put(...args);
  });
  try {
    const refused = await send(false);
    expect(store).toHaveBeenCalled();
    expect(refused.status).toBe(409);
    expect(ErrorBody.parse(refused.body).error).toMatchObject({
      code: 'conflict',
      details: [{ path: 'wasPublished' }],
    });
    expect((await w.author.call('get', path)).body).toEqual(before.body);
    expect(keysOf(courseId)).toEqual(original);
    expect((await send(true)).status).toBe(201);
  } finally {
    store.mockRestore();
  }
}

describe('a package sent to a module', () => {
  it.each([
    ['scorm', () => packageZip()],
    ['cmi5', () => cmi5Zip()],
    [
      'scorm',
      () =>
        packageZip(
          [{ name: 'two.html', data: 'Second SCO' }],
          manifest12('index.html', SECOND_SCO),
        ),
    ],
  ] as const)(
    'requires review if the draft is published while storing %s ZIP %#',
    async (kind, makeZip) => {
      const { courseId, moduleId } = await divided();
      const path = `/courses/${courseId}/modules`;
      const send = (wasPublished: boolean) =>
        w.author.upload(
          `${path}/${moduleId}/${kind}-package?revision=1&wasPublished=${wasPublished}`,
          makeZip(),
          undefined,
          'post',
        );
      await checkPublicationRace(courseId, send);
    },
  );

  it.each(['scorm', 'cmi5'] as const)(
    'refuses a stale %s append after a lost answer',
    async (kind) => {
      const { courseId, moduleId } = await divided();
      const path = `/courses/${courseId}/modules/${moduleId}/${kind}-package`;
      const zip = kind === 'scorm' ? packageZip() : cmi5Zip();
      const send = (revision: number) =>
        w.author.upload(`${path}?revision=${revision}`, zip, undefined, 'post');
      const first = await send(1);
      expect(first.status).toBe(201);
      const stored = keysOf(courseId);

      const repeat = await send(1);
      expect(repeat.status).toBe(409);
      expect(codeOf(repeat)).toBe('modules_changed');
      const now = await w.author.call('get', `/courses/${courseId}/modules`);
      expect(now.body).toEqual(first.body.course);
      expect(keysOf(courseId)).toEqual(stored);

      expect((await send(2)).status).toBe(201);
      expect(keysOf(courseId)).toHaveLength(2 * stored.length);
    },
  );

  it.each([
    ['single-lesson', () => packageZip()],
    [
      'multi-lesson',
      () =>
        packageZip(
          [{ name: 'two.html', data: 'Second SCO' }],
          manifest12('index.html', SECOND_SCO),
        ),
    ],
  ] as const)(
    'removes a competing %s ZIP stored after the revision changes',
    async (_kind, zip) => {
      const { courseId, moduleId } = await divided();
      const path = `/courses/${courseId}/modules/${moduleId}`;
      const put = w.store.put.bind(w.store);
      const held = Promise.withResolvers<void>();
      const release = Promise.withResolvers<void>();
      const store = vi.spyOn(w.store, 'put').mockImplementationOnce(async (...args) => {
        held.resolve();
        await release.promise;
        return put(...args);
      });
      const pending = w.author
        .upload(`${path}/scorm-package?revision=1`, zip(), undefined, 'post')
        .then((res) => res);
      try {
        await Promise.race([
          held.promise,
          pending.then(() => {
            throw Error('Upload ended before storing');
          }),
        ]);
        const winner = await w.author.upload(
          `${path}/cmi5-package?revision=1`,
          cmi5Zip(),
          undefined,
          'post',
        );
        expect(winner.status).toBe(201);
        const winningKeys = keysOf(courseId).filter((key) => key.startsWith('cmi5/'));
        expect(winningKeys.length).toBeGreaterThan(0);

        release.resolve();
        const stale = await pending;
        expect(stale.status).toBe(409);
        expect(codeOf(stale)).toBe('modules_changed');
        expect(keysOf(courseId)).toEqual(winningKeys);
        expect((await w.author.call('get', `/courses/${courseId}/modules`)).body).toEqual(
          winner.body.course,
        );
        const leftovers = await w.db.select().from(schema.packageLeftovers);
        expect(leftovers.filter(({ storagePrefix }) => storagePrefix.includes(courseId))).toEqual(
          [],
        );
      } finally {
        release.resolve();
        await pending;
        store.mockRestore();
      }
    },
  );

  it.each(['', '1.5', '-1', '9007199254740992'])(
    'rejects an invalid revision %j without storing',
    async (revision) => {
      const { courseId, moduleId } = await divided();
      const path = `/courses/${courseId}/modules/${moduleId}/scorm-package?revision=${revision}`;
      const result = await w.author.upload(path, packageZip(), undefined, 'post');
      expect(result.status).toBe(400);
      expect(codeOf(result)).toBe('validation_failed');
      expect(keysOf(courseId)).toEqual([]);
    },
  );

  it('becomes its last item, and the answer holds the whole course', async () => {
    const { courseId, moduleId, itemId } = await divided();
    const res = await add(courseId, moduleId.toUpperCase());

    expect(res.status).toBe(201);
    const uploaded = UploadedScormItem.parse(res.body);
    expect(uploaded.package).toMatchObject({ courseId, version: 1, title: 'Fire safety basics' });
    expect(uploaded.course).toMatchObject({ courseId, revision: 2 });
    expect(uploaded.course.modules[0].items).toMatchObject([
      { id: itemId },
      { id: uploaded.itemId, title: 'Fire safety basics', content: { kind: 'scorm' } },
    ]);
    const now = await w.author.call('get', `/courses/${courseId}/modules`);
    expect(now.body).toEqual(uploaded.course);
    expect(w.logLines()).toContainEqual(
      expect.objectContaining({ msg: 'scorm package added', courseId, itemId: uploaded.itemId }),
    );
  });

  it('needs the course to be saved with modules first', async () => {
    const courseId = await newCourse(LINK);
    const res = await add(courseId, courseId);
    expect([res.status, codeOf(res)]).toEqual([409, 'conflict']);
    expect(keysOf(courseId)).toEqual([]);
  });
});

describe('a package in a page', () => {
  const doc = {
    type: 'doc',
    content: [
      { type: 'paragraph', content: [{ type: 'text', text: 'Read this first' }] },
      { type: 'package' },
    ],
  };

  it('has its words before it is started, and is done when the package is', async () => {
    const { courseId, moduleId, itemId } = await divided();
    const page = await w.author.call('post', '/lesson-pages', { doc });
    const { id: pageId } = SavedPage.parse(page.body);
    const save = (revision: number, content: object) =>
      w.author.call('put', `/courses/${courseId}/modules`, {
        revision,
        modules: [
          { id: moduleId, title: 'Practice', items: [{ id: itemId, title: 'Page', content }] },
        ],
      });
    const early = await save(1, { kind: 'scorm', pageId });
    expect([early.status, codeOf(early)]).toEqual([409, 'conflict']);
    expect((await save(1, { kind: 'page', pageId })).status).toBe(200);
    const uploaded = UploadedScormItem.parse((await replace(courseId, itemId)).body);
    const [item] = uploaded.course.modules[0].items;
    expect(item.content).toEqual({ kind: 'scorm', pageId });
    expect((await save(uploaded.course.revision, { kind: 'scorm', pageId })).status).toBe(200);

    expect((await w.author.call('post', `/courses/${courseId}/publish`)).status).toBeLessThan(300);
    const learner = await w.actor();
    const enrolment = { organisationId: w.org, userId: learner.id, courseId };
    await w.db.insert(schema.enrolments).values(enrolment);
    const at = `/me/courses/${courseId}`;
    expect((await learner.call('get', `${at}/items/${itemId}/page`)).body).toEqual({ page: doc });
    const outline = MyOutline.parse((await learner.call('get', `${at}/outline`)).body);
    expect(outline.modules[0].items).toMatchObject([
      {
        kind: 'scorm',
        hasPage: true,
        completion: { rule: 'content_reports' },
        state: 'not_started',
      },
    ]);
    const stranger = await w.actor();
    expect((await stranger.call('get', `${at}/items/${itemId}/page`)).status).toBe(404);
  });
});

describe('a package sent to an item', () => {
  it.each(['scorm', 'cmi5'] as const)(
    'requires review when publishing overlaps a %s replacement',
    async (kind) => {
      const { courseId, itemId } = await divided();
      const path = `/courses/${courseId}/items/${itemId}/${kind}-package`;
      const zip = kind === 'scorm' ? packageZip() : cmi5Zip();
      const first = await w.author.upload(path, zip);
      const shape = kind === 'scorm' ? UploadedScormItem : UploadedCmi5Item;
      const { course } = shape.parse(first.body);
      const seen = course.modules[0].items[0].package?.id;
      expect(seen).toBeDefined();
      expect(keysOf(courseId).length).toBeGreaterThan(0);
      await checkPublicationRace(courseId, (wasPublished) =>
        w.author.upload(`${path}?seenPackage=${seen}&wasPublished=${wasPublished}`, zip),
      );
    },
  );

  it('replaces what the item was', async () => {
    const { courseId, itemId } = await divided();
    const uploaded = UploadedScormItem.parse((await replace(courseId, itemId)).body);
    expect(uploaded.itemId).toBe(itemId);
    expect(uploaded.course.modules[0].items).toMatchObject([
      { id: itemId, title: 'Page', content: { kind: 'scorm' } },
    ]);
  });

  it('works for the only item of a course that was never divided', async () => {
    const courseId = await newCourse(LINK);
    const uploaded = UploadedScormItem.parse((await replace(courseId, courseId)).body);
    expect(uploaded).toMatchObject({
      itemId: courseId,
      course: { revision: 1, modules: [{ id: courseId, items: [{ content: { kind: 'scorm' } }] }] },
    });
  });

  it.each([
    ['its item', (courseId: string) => replace(courseId, courseId)],
    ['the course', (id: string) => w.author.upload(`/courses/${id}/scorm-package`, packageZip())],
  ])('sent to %s is not overwritten by a save from before it', async (_, upload) => {
    const courseId = await newCourse(LINK);
    const path = `/courses/${courseId}/modules`;
    const { revision } = CourseModules.parse((await w.author.call('get', path)).body);
    expect((await upload(courseId)).status).toBe(201);

    const items = [{ id: courseId, title: 'Page', content: LINK }];
    const old = await w.author.call('put', path, { revision, modules: [{ title: 'One', items }] });

    expect([old.status, codeOf(old)]).toEqual([409, 'modules_changed']);
    const now = CourseModules.parse((await w.author.call('get', path)).body);
    expect(now.modules[0].items).toMatchObject([{ content: { kind: 'scorm' } }]);
  });
});

describe('a package for a module or a course that is full', () => {
  it('says which of the two has no room, and keeps none of its files', async () => {
    const courseId = await newCourse();
    const items = Array.from({ length: MAX_MODULE_ITEMS }, (_, at) => ({
      title: `Page ${at + 1}`,
      content: LINK,
    }));
    const save = (revision: number, modules: object[]) =>
      w.author.call('put', `/courses/${courseId}/modules`, { revision, modules });
    const one = CourseModules.parse((await save(0, [{ title: 'One', items }])).body);
    const inModule = await add(courseId, one.modules[0].id);
    expect([inModule.status, codeOf(inModule)]).toEqual([409, 'module_full']);

    const first = one.modules[0];
    const kept = first.items.map(({ id, title }) => ({ id, title }));
    const all = [
      { id: first.id, title: 'One', items: kept },
      { title: 'Two', items },
      { title: 'Three', items: [] },
    ];
    const three = CourseModules.parse((await save(1, all)).body);
    const inCourse = await add(courseId, three.modules[2].id);
    expect([inCourse.status, codeOf(inCourse)]).toEqual([409, 'course_full']);
    expect(keysOf(courseId)).toEqual([]);
  });
});

describe('a package with nowhere to go', () => {
  it('is answered 404, and none of its files are kept', async () => {
    const { courseId, moduleId } = await divided();
    const elsewhere = await w.actor(['author'], w.otherOrg);
    const answers = [
      await add(courseId, NOWHERE),
      await replace(courseId, NOWHERE),
      await add(NOWHERE, moduleId),
      await add(courseId, moduleId, packageZip(), elsewhere),
    ];
    expect(answers.map((res) => [res.status, codeOf(res)])).toEqual(
      answers.map(() => [404, 'not_found']),
    );
    expect(keysOf(courseId)).toEqual([]);
  });

  it('is refused at the course itself, once it has modules', async () => {
    const { courseId } = await divided();
    const res = await w.author.upload(`/courses/${courseId}/scorm-package`, packageZip());
    expect([res.status, codeOf(res)]).toEqual([409, 'conflict']);
    expect(keysOf(courseId)).toEqual([]);
  });
});

describe('a cmi5 package', () => {
  it('has the same two ways in', async () => {
    const { courseId, moduleId, itemId } = await divided();
    const base = `/courses/${courseId}`;
    const zip = cmi5Zip();
    const added = await w.author.upload(
      `${base}/modules/${moduleId}/cmi5-package`,
      zip,
      undefined,
      'post',
    );
    const replaced = await w.author.upload(`${base}/items/${itemId}/cmi5-package`, zip);
    expect(UploadedCmi5Item.parse(added.body).course.modules[0].items).toHaveLength(2);
    expect(UploadedCmi5Item.parse(replaced.body).itemId).toBe(itemId);
  });
});
