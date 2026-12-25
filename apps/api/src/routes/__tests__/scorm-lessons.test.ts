import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  CourseModules,
  ErrorBody,
  ItemLaunchResponse,
  UploadedScormItem,
} from '@open-lms/contracts';
import { schema } from '@open-lms/db';
import {
  commit,
  newCourse,
  openPlayerWorld,
  packageZip,
  type PlayerWorld,
  sessionOf,
  upload,
} from '../../scorm/__tests__/player-world.js';
import { manifest12, SECOND_SCO } from '../../scorm/package/__tests__/packages.js';

const FOLDER = `<item identifier="f"><title>Tools</title>${SECOND_SCO}</item>`;
const zipOf = (second: string, files = 0) =>
  packageZip(
    [
      { name: 'two.html', data: 'Lesson two' },
      ...Array.from({ length: files }, (_, at) => ({ name: `f${at}.txt`, data: 'x' })),
    ],
    manifest12('index.html', second),
  );

let w: PlayerWorld;
beforeAll(async () => {
  w = await openPlayerWorld();
});
afterAll(() => w.close());

const refusalOf = (res: { body: unknown }) => ErrorBody.parse(res.body).error;
const keysOf = (courseId: string) =>
  [...w.store.objects.keys()].filter((key) => key.includes(courseId));

async function divided() {
  const courseId = await newCourse(w);
  const modules = [{ title: 'Practice', items: [] }];
  const path = `/courses/${courseId}/modules`;
  const res = await w.author.call('put', path, { revision: 0, modules });
  return { courseId, moduleId: CourseModules.parse(res.body).modules[0].id };
}

const send = (courseId: string, moduleId: string, zip: Buffer) =>
  w.author.upload(`/courses/${courseId}/modules/${moduleId}/scorm-package`, zip, undefined, 'post');

describe('a SCORM package with several lessons', () => {
  it('becomes an item for each lesson, and its files are stored once', async () => {
    const { courseId, moduleId } = await divided();
    const res = await send(courseId, moduleId, zipOf(FOLDER));
    expect(res.status).toBe(201);
    const { itemId, itemIds, course } = UploadedScormItem.parse(res.body);
    expect(course.modules).toMatchObject([
      { id: moduleId, items: [{ id: itemId, title: 'Fire safety basics' }] },
      { title: 'Tools', items: [{ id: itemIds?.[1], title: 'Two', content: { kind: 'scorm' } }] },
    ]);
    expect(itemIds).toHaveLength(2);
    expect(keysOf(courseId)).toHaveLength(4);
    expect(w.logLines()).toContainEqual(
      expect.objectContaining({ msg: 'scorm package added', courseId, lessons: 2 }),
    );
  });

  it('opens each lesson at its own page, and each counts for itself', async () => {
    const { courseId, moduleId } = await divided();
    const sent = await send(courseId, moduleId, zipOf(SECOND_SCO));
    const [one, two] = UploadedScormItem.parse(sent.body).itemIds ?? [];
    await w.author.call('post', `/courses/${courseId}/publish`);
    const learner = await w.actor();
    await w.db
      .insert(schema.enrolments)
      .values({ organisationId: w.org, userId: learner.id, courseId });

    const path = `/me/courses/${courseId}/items/${two}/launch`;
    const launched = ItemLaunchResponse.parse((await learner.call('post', path)).body);
    const { pathname, hostname: host } = new URL(launched.scorm?.playerUrl ?? '');
    const played = { attemptId: launched.attempt.attemptId, path: pathname, host, page: 0 };
    expect(JSON.stringify((await sessionOf(w, played)).body)).toContain('two.html');
    const values = { 'cmi.core.lesson_status': 'completed' };
    expect((await commit(w, played, 0, values)).status).toBe(200);

    const outline = await learner.call('get', `/me/courses/${courseId}/outline`);
    expect(outline.body).toMatchObject({
      itemCounts: { total: 2, completed: 1 },
      modules: [
        {
          items: [
            { id: one, state: 'not_started' },
            { id: two, state: 'completed' },
          ],
        },
      ],
    });
  });

  it('is refused for one item and for a course without modules, and nothing is kept', async () => {
    const empty = await newCourse(w);
    // Its only item has the course's own id, and is there once the course has something to play.
    const plain = await newCourse(w);
    await upload(w, plain);
    const { courseId, moduleId } = await divided();
    const one = UploadedScormItem.parse((await send(courseId, moduleId, packageZip())).body);
    const before = [...keysOf(plain), ...keysOf(courseId)];
    const zip = zipOf(SECOND_SCO);
    const answers = [
      await w.author.upload(`/courses/${empty}/scorm-package`, zip),
      await w.author.upload(`/courses/${plain}/scorm-package`, zip),
      await w.author.upload(`/courses/${plain}/items/${plain}/scorm-package`, zip),
      await w.author.upload(`/courses/${courseId}/items/${one.itemId}/scorm-package`, zip),
    ];
    for (const res of answers) {
      expect(res.status).toBe(422);
      expect(refusalOf(res)).toMatchObject({
        message: expect.stringContaining('has 2 lessons') as string,
        details: [{ path: 'multi_sco_unsupported' }],
      });
    }
    expect(keysOf(empty)).toEqual([]);
    expect([...keysOf(plain), ...keysOf(courseId)]).toEqual(before);
  });

  it('is refused when its folders are more modules than a course can hold', async () => {
    const { courseId, moduleId } = await divided();
    const folders = Array.from({ length: 50 }, (_, at) =>
      FOLDER.replace('"f"', `"f${at}"`).replace('"item2"', `"i${at}"`),
    ).join('');
    const res = await send(courseId, moduleId, zipOf(folders));
    expect(res.status).toBe(422);
    expect(refusalOf(res).details).toMatchObject([{ path: 'too_many_modules' }]);
    expect(keysOf(courseId)).toEqual([]);
  });

  it('is refused when it has too many lessons for its number of files', async () => {
    const { courseId, moduleId } = await divided();
    const lessons = Array.from({ length: 199 }, (_, at) =>
      SECOND_SCO.replace('"item2"', `"i${at}"`),
    ).join('');
    const res = await send(courseId, moduleId, zipOf(lessons, 500));
    expect(refusalOf(res).details).toMatchObject([{ path: 'too_many_lessons' }]);
    expect(keysOf(courseId)).toEqual([]);
  });
});
