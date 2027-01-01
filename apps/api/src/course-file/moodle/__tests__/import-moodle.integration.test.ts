import { randomUUID } from 'node:crypto';
import { ImportedMoodleCourse, MOODLE_FILE_TYPE } from '@open-lms/contracts';
import { schema } from '@open-lms/db';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type Actor } from '../../../__tests__/world.js';
import { pdf } from '../../../lesson-files/__tests__/file-bytes.js';
import { mp4 } from '../../../videos/probe/__tests__/media-bytes.js';
import { type CourseWorld, openCourseWorld, png } from '../../__tests__/course-world.js';
import { mbz, oldMbz, tarOf } from './backup-builder.js';

const { courses, lessonPages, lessonPictures, videos, lessonFiles } = schema;
const PATH = '/courses/import/moodle';
const EXIT = { name: 'exit.png', bytes: png('exit').bytes };
const BACKUP = {
  sections: [
    {
      name: 'Start',
      activities: [
        {
          ...{ kind: 'page', name: 'Exits', files: [EXIT] },
          values: {
            content:
              '<p onclick="steal()">Use the stairs</p><script>steal()</script><img src="@@PLUGINFILE@@/exit.png" alt="Exit">',
          },
        },
        { kind: 'resource', name: 'Plan', files: [{ name: 'Plan.pdf', bytes: pdf() }] },
        { kind: 'resource', name: 'Tour', files: [{ name: 'Tour.mp4', bytes: mp4() }] },
        { kind: 'quiz', name: 'Ready?' },
      ],
    },
  ],
};

let w: CourseWorld;
let author: Actor;
beforeAll(async () => {
  w = await openCourseWorld();
  author = await w.actor(['author']);
});
afterAll(() => w.close());

const send = (actor: Actor, bytes: Buffer, query = '') =>
  actor.upload(`${PATH}${query}`, bytes, MOODLE_FILE_TYPE, 'post');
const allCourses = () => w.db.select().from(courses);

describe('a course from the backup of one in Moodle', () => {
  it.each([
    ['as Moodle makes it', mbz],
    ['as an older one did', oldMbz],
  ])('is a draft with its pages and uploads, %s', async (_what, packed) => {
    const res = await send(author, packed(BACKUP));
    expect(res.status).toBe(201);
    const { course, leftOut } = ImportedMoodleCourse.parse(res.body);
    expect(course).toMatchObject({ title: 'Fire safety', published: false });
    expect(leftOut).toEqual({
      count: 1,
      first: [{ section: 'Start', title: 'Ready?', kind: 'quiz', why: 'activity' }],
    });
    const { body } = await author.call('get', `/courses/${course.id}/modules`);
    expect(body.modules).toMatchObject([
      {
        title: 'Start',
        items: [
          { title: 'Exits', content: { kind: 'page' } },
          { title: 'Plan', content: { kind: 'file' } },
          { title: 'Tour', content: { kind: 'video' } },
        ],
      },
    ]);
    const { pageId } = body.modules[0].items[0].content;
    const [page] = await w.db.select().from(lessonPages).where(eq(lessonPages.id, pageId));
    expect(JSON.stringify(page.doc)).toContain('Use the stairs');
    expect(JSON.stringify(page.doc)).not.toMatch(/steal|script|onclick/);
    const [pictureId] = page.pictureIds;
    const [picture] = await w.db
      .select()
      .from(lessonPictures)
      .where(eq(lessonPictures.id, pictureId));
    expect(picture).toMatchObject({ organisationId: w.org, contentType: 'image/png' });
    expect(picture.bytes).toEqual(EXIT.bytes);
  });

  it('is made once for one key, and says again what was left out', async () => {
    const query = `?key=${randomUUID()}`;
    const first = await send(author, mbz(BACKUP), query);
    const before = await allCourses();
    const second = await send(author, mbz(BACKUP), query);
    expect(second.body).toMatchObject({
      course: { id: first.body.course.id },
      leftOut: { count: 1 },
    });
    expect(await allCourses()).toHaveLength(before.length);
  });

  it('is made without a page that is too long, and names it', async () => {
    const content = `<img src="data:image/png;base64,${'A'.repeat(4 * 1024 ** 2)}">`;
    const [start] = BACKUP.sections;
    const activities = [...start.activities, { kind: 'page', name: 'Map', values: { content } }];
    const res = await send(author, mbz({ sections: [{ ...start, activities }] }));
    expect(res.status).toBe(201);
    const { course, leftOut } = ImportedMoodleCourse.parse(res.body);
    expect(leftOut).toEqual({
      count: 2,
      first: [
        { section: 'Start', title: 'Ready?', kind: 'quiz', why: 'activity' },
        { section: 'Start', title: 'Map', kind: 'page', why: 'too_long' },
      ],
    });
    const { body } = await author.call('get', `/courses/${course.id}/modules`);
    const titles = body.modules[0].items.map(({ title }: { title: string }) => title);
    expect(titles).toEqual(['Exits', 'Plan', 'Tour']);
  });

  it('leaves nothing when the file is refused', async () => {
    const counts = async () => [
      (await allCourses()).length,
      (await w.db.select().from(videos)).length,
      (await w.db.select().from(lessonFiles)).length,
    ];
    const before = await counts();
    const unsafe = { ...BACKUP, more: [{ name: '../../etc/cron.d/x', data: 'x' }] };
    for (const bytes of [
      mbz(unsafe),
      mbz(BACKUP).subarray(0, -40),
      tarOf([{ name: 'course.json', data: '{}' }]),
      Buffer.from('not a backup'),
    ]) {
      const res = await send(author, bytes);
      expect(res.status).toBe(422);
      expect(res.body.error.code).toBe('package_refused');
    }
    expect(await counts()).toEqual(before);
  });

  it('is for people who manage courses, and stays in their company', async () => {
    const learner = await w.actor(['learner']);
    expect((await send(learner, mbz(BACKUP))).status).toBe(403);
    const other = await w.actor(['author'], w.otherOrg);
    const { body } = await send(other, mbz(BACKUP));
    expect((await other.call('get', `/courses/${body.course.id}`)).status).toBe(200);
    expect((await author.call('get', `/courses/${body.course.id}`)).status).toBe(404);
  });
});
