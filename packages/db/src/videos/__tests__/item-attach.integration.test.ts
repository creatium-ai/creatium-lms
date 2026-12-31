import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { seedInModules } from '../../__tests__/course-item-seeds.js';
import { ageAttempt, seedCourse, unnamed } from '../../__tests__/course-seeds.js';
import { FILE_ITEM, seedLessonFile } from '../../__tests__/file-seeds.js';
import { seedLtiTool } from '../../__tests__/lti-seeds.js';
import {
  LINK_ITEM,
  SCORM_ITEM,
  seedItem,
  seedModule,
  VIDEO_ITEM,
} from '../../__tests__/module-seeds.js';
import { PAGE_ITEM, pageDoc, seedPage } from '../../__tests__/page-seeds.js';
import { openTestDb, seedOrganisation, type OpenTestDb } from '../../__tests__/test-db.js';
import {
  fileItem,
  PART,
  READY,
  seedFileEnrolment,
  seedVideo,
} from '../../__tests__/video-seeds.js';
import { updateCourse } from '../../courses/authoring.js';
import { launchItem } from '../../courses/items/launch.js';
import { launchCourse } from '../../courses/launch.js';
import { findMyOutline } from '../../courses/items/outline.js';
import { findCourseModules, type PackageTarget, saveCourseModules } from '../../courses/index.js';
import { reportProgress } from '../../courses/progress.js';
import { addScormPackage } from '../../courses/scorm/index.js';
import { newPackage } from '../../__tests__/scorm-seeds.js';
import { savePage } from '../../lesson-pages/change.js';
import * as schema from '../../schema.js';
import { attachVideo, type ProbedVideo } from '../attach.js';
import { findAttachedItem } from '../attached.js';
import { removeCaptions, saveCaptions } from '../captions.js';
import { claimVideoGarbage } from '../sweep.js';
import { claimCompletion, endVideoUpload, listVideoUploads, startVideoUpload } from '../uploads.js';

const { attempts, auditEvents, courseItems, courseModules, courses, lessonPages } = schema;
const { videoCaptions, videos } = schema;
const { MAX_COURSE_ITEMS, MAX_MODULE_ITEMS } = schema;

const EMPTY = { published: false, kind: null, contentUrl: null, completionRule: null } as const;
const PROBED: ProbedVideo = { contentType: 'video/webm', codecs: 'vp9,opus', durationSeconds: 300 };
const LIMITS = { maxBytes: 100, partSize: PART, openPerCourse: 50, openPerOrganisation: 500 };

let t: OpenTestDb;
let org: string;

beforeAll(async () => {
  t = await openTestDb();
  org = await seedOrganisation(t.db);
});

afterAll(() => t.close());

const start = (
  courseId: string,
  target?: PackageTarget,
  organisationId = org,
  fileName = 'Lesson 1.mp4',
) =>
  startVideoUpload(
    t.db,
    unnamed(organisationId),
    { courseId, target, fileName, byteSize: 10 },
    LIMITS,
  );
const attach = (videoId: string) => attachVideo(t.db, unnamed(org), videoId, PROBED);
/** An upload that was started now, and has all its parts. */
async function completing(courseId: string, target: PackageTarget, fileName?: string) {
  const started = await start(courseId, target, org, fileName);
  if (started.status !== 'started') {
    throw new Error(started.status);
  }
  await claimCompletion(t.db, org, started.video.id);
  return started.video;
}
const itemRow = async (id: string) =>
  (await t.db.select().from(courseItems).where(eq(courseItems.id, id)))[0];

const skillsOf = (itemId: string) =>
  t.db
    .select()
    .from(schema.assessmentSkills)
    .where(eq(schema.assessmentSkills.courseItemId, itemId));
async function seedSkills(n: number): Promise<string[]> {
  const rows = Array.from({ length: n }, (_, i) => ({ organisationId: org, name: `Skill ${i}` }));
  const made = await t.db.insert(schema.skills).values(rows).returning({ id: schema.skills.id });
  return made.map(({ id }) => id);
}

async function attached(courseId: string, target: PackageTarget, fileName?: string) {
  const video = await completing(courseId, target, fileName);
  const result = await attach(video.id);
  if (result.status !== 'attached') {
    throw new Error(result.status);
  }
  return { ...result, itemId: result.itemId ?? '' };
}

async function aModule(items: Parameters<typeof seedItem>[3][] = []) {
  const courseId = await seedCourse(t.db, org, EMPTY);
  const module = await seedModule(t.db, { organisationId: org, courseId });
  const ids: string[] = [];
  for (const [position, values] of items.entries()) {
    ids.push(await seedItem(t.db, module, position, values));
  }
  return { courseId, module, moduleId: module.id, ids };
}

async function fill(courseId: string, module: Awaited<ReturnType<typeof seedModule>>, n: number) {
  const place = { organisationId: org, courseId, moduleId: module.id };
  const rows = Array.from({ length: n }, (_, position) => ({ ...LINK_ITEM, ...place, position }));
  await t.db.insert(courseItems).values(rows);
}

describe('starting an upload for a place in a course', () => {
  it('remembers the module or the item, and lists all of the course', async () => {
    const { courseId, moduleId, ids } = await aModule([VIDEO_ITEM]);
    expect((await start(courseId, { moduleId })).status).toBe('started');
    expect((await start(courseId, { itemId: ids[0] })).status).toBe('started');
    expect(await listVideoUploads(t.db, org, courseId)).toMatchObject([
      { courseId, moduleId, itemId: null },
      { courseId, moduleId: null, itemId: ids[0] },
    ]);
  });

  it('refuses a place that is not in this course, and a course of another company', async () => {
    const { courseId, moduleId } = await aModule();
    const other = await aModule([LINK_ITEM]);
    expect(await start(courseId, { moduleId: other.moduleId })).toEqual({ status: 'no_place' });
    expect(await start(courseId, { itemId: other.ids[0] })).toEqual({ status: 'no_place' });
    const elsewhere = await seedOrganisation(t.db);
    expect(await start(courseId, { moduleId }, elsewhere)).toEqual({ status: 'not_found' });
  });

  it('refuses a course without modules, but not its one item', async () => {
    const courseId = await seedCourse(t.db, org, { published: false });
    expect(await start(courseId, { moduleId: courseId })).toEqual({ status: 'not_divided' });
    expect(await start(courseId, { itemId: courseId })).toMatchObject({ status: 'started' });
  });

  it('refuses a full module and a full course', async () => {
    const { courseId, module, moduleId } = await aModule();
    await fill(courseId, module, MAX_MODULE_ITEMS);
    expect(await start(courseId, { moduleId })).toEqual({ status: 'module_full' });
    const second = await seedModule(t.db, { organisationId: org, courseId }, 1);
    await fill(courseId, second, MAX_COURSE_ITEMS - MAX_MODULE_ITEMS);
    const third = await seedModule(t.db, { organisationId: org, courseId }, 2);
    expect(await start(courseId, { moduleId: third.id })).toEqual({ status: 'course_full' });
  });

  it('refuses an item of another kind that people have started, and takes a started video', async () => {
    const who = await seedInModules(t.db, org, [LINK_ITEM, VIDEO_ITEM]);
    for (const itemId of who.items) {
      expect((await launchItem(t.db, { ...who, itemId })).status).toBe('launched');
    }
    const [link, video] = who.items;
    expect(await start(who.courseId, { itemId: link })).toEqual({ status: 'kind_in_use' });
    expect((await start(who.courseId, { itemId: video })).status).toBe('started');
  });

  it('refuses an item of another kind that people started since', async () => {
    const who = await seedInModules(t.db, org, [LINK_ITEM]);
    const [itemId] = who.items;
    const upload = await completing(who.courseId, { itemId });
    await launchItem(t.db, { ...who, itemId });
    expect(await attach(upload.id)).toEqual({ status: 'kind_in_use' });
  });
});

describe('a completed upload for a module', () => {
  it('is a new item at its end, called what the file is called', async () => {
    const { courseId, moduleId, ids } = await aModule([LINK_ITEM]);
    const { itemId, video, course } = await attached(courseId, { moduleId }, 'Talk 2.0.final.mp4');
    expect(video).toMatchObject({ state: 'ready', ...PROBED });
    expect(course).toMatchObject({ id: courseId, videoId: null, modulesRevision: 1 });
    expect(await findCourseModules(t.db, org, courseId)).toMatchObject({
      revision: 1,
      canChange: true,
      modules: [
        {
          items: [
            { id: ids[0] },
            {
              id: itemId,
              title: 'Talk 2.0.final',
              kind: 'video',
              contentUrl: null,
              videoId: video.id,
              durationSeconds: 300,
              completionPercent: 90,
            },
          ],
        },
      ],
    });
    const [event] = await t.db.select().from(auditEvents).where(eq(auditEvents.targetId, courseId));
    const details = { videoId: video.id, itemId, contentType: 'video/webm' };
    expect(event).toMatchObject({ action: 'course.video_attached', details });
  });

  it.each([
    [`${'a'.repeat(250)}.mp4`, 'a'.repeat(200)],
    ['.mp4', 'Video'],
    ['Part 2.0', 'Part 2.0'],
  ])('gives %s a title that fits', async (fileName, title) => {
    const { courseId, moduleId } = await aModule();
    const { itemId } = await attached(courseId, { moduleId }, fileName);
    expect((await itemRow(itemId)).title).toBe(title);
  });

  it('goes nowhere else when the module or the item was taken out meanwhile', async () => {
    const { courseId, moduleId, ids } = await aModule([LINK_ITEM]);
    const another = await seedModule(t.db, { organisationId: org, courseId }, 1);
    const forModule = await completing(courseId, { moduleId });
    const forItem = await completing(courseId, { itemId: ids[0] });
    const saved = await saveCourseModules(t.db, unnamed(org), {
      courseId,
      revision: 0,
      modules: [{ id: another.id, title: 'Left', items: [] }],
    });
    expect(saved.status).toBe('saved');
    for (const { id } of [forModule, forItem]) {
      expect(await attach(id)).toEqual({ status: 'no_place' });
      const [video] = await t.db.select().from(videos).where(eq(videos.id, id));
      expect(video.state).toBe('completing');
    }
    expect(await findCourseModules(t.db, org, courseId)).toMatchObject({
      modules: [{ items: [] }],
    });
    expect(await t.db.$count(courseModules, eq(courseModules.courseId, courseId))).toBe(1);
  });

  it('is refused when the module filled up meanwhile', async () => {
    const { courseId, module, moduleId } = await aModule();
    const video = await completing(courseId, { moduleId });
    await fill(courseId, module, MAX_MODULE_ITEMS);
    expect(await attach(video.id)).toEqual({ status: 'module_full' });
  });

  it('is found again for an answer that was lost, while the item plays it', async () => {
    const { courseId, moduleId } = await aModule();
    const { itemId, video } = await attached(courseId, { moduleId });
    expect(await findAttachedItem(t.db, org, video.id)).toMatchObject({
      itemId,
      course: { id: courseId },
    });
    expect(await findAttachedItem(t.db, await seedOrganisation(t.db), video.id)).toBeUndefined();
    await attached(courseId, { itemId });
    expect(await findAttachedItem(t.db, org, video.id)).toBeUndefined();
  });
});

describe('a completed upload for an item', () => {
  it('takes the place of an address, and keeps its title and the share to watch', async () => {
    const { courseId, ids } = await aModule([{ ...VIDEO_ITEM, completionPercent: 70 }]);
    const { itemId, video, replacedVideoId } = await attached(courseId, { itemId: ids[0] });
    expect([itemId, replacedVideoId]).toEqual([ids[0], null]);
    expect(await itemRow(itemId)).toMatchObject({
      title: VIDEO_ITEM.title,
      contentUrl: null,
      videoId: video.id,
      durationSeconds: 300,
      completionPercent: 70,
    });
  });

  it('takes the place of a package nobody started, and a package that of a video', async () => {
    const { courseId, ids } = await aModule([SCORM_ITEM]);
    const target = { itemId: ids[0] };
    const { video } = await attached(courseId, target);
    expect(await itemRow(ids[0])).toMatchObject({ kind: 'video', videoId: video.id });
    await addScormPackage(t.db, unnamed(org), { ...newPackage(courseId), target });
    expect(await itemRow(ids[0])).toMatchObject({ kind: 'scorm', videoId: null });
    const letGo = and(
      eq(auditEvents.targetId, courseId),
      eq(auditEvents.action, 'course.video_detached'),
    );
    expect(await t.db.select().from(auditEvents).where(letGo)).toMatchObject([
      { details: { videoId: video.id, itemId: ids[0] } },
    ]);
  });

  it('is the course itself while that has no modules, and its first item once it has', async () => {
    const whole = await seedCourse(t.db, org, EMPTY);
    const { video } = await attached(whole, { itemId: whole });
    const [course] = await t.db.select().from(courses).where(eq(courses.id, whole));
    expect(course).toMatchObject({ videoId: video.id, hasModules: false });
    expect(await findAttachedItem(t.db, org, video.id)).toMatchObject({ itemId: whole });

    const divided = await seedCourse(t.db, org, { published: false });
    const upload = await completing(divided, { itemId: divided });
    await saveCourseModules(t.db, unnamed(org), {
      courseId: divided,
      revision: 0,
      modules: [
        { id: divided, title: 'One', items: [{ id: divided, title: 'A', description: null }] },
      ],
    });
    expect((await attach(upload.id)).status).toBe('attached');
    expect(await itemRow(divided)).toMatchObject({ videoId: upload.id, title: 'A' });
  });
});

describe('an item that was given other content while an upload for it came in', () => {
  const videoRow = async (id: string) =>
    (await t.db.select().from(videos).where(eq(videos.id, id)))[0];

  it('keeps the newer of two uploads when that is complete first', async () => {
    const { courseId, ids } = await aModule([VIDEO_ITEM]);
    const target = { itemId: ids[0] };
    const older = await completing(courseId, target);
    const newer = await completing(courseId, target);
    expect(await attach(newer.id)).toMatchObject({ status: 'attached' });
    const before = await findCourseModules(t.db, org, courseId);

    expect(await attach(older.id)).toEqual({ status: 'item_changed' });
    expect(await findCourseModules(t.db, org, courseId)).toEqual(before);
    expect(await itemRow(ids[0])).toMatchObject({ videoId: newer.id });
    const attachings = and(
      eq(auditEvents.targetId, courseId),
      eq(auditEvents.action, 'course.video_attached'),
    );
    expect(await t.db.$count(auditEvents, attachings)).toBe(1);

    // Ended as the API does, it holds no room, and the sweep takes its file.
    const refused = { refused: 'item_changed' } as const;
    expect(await endVideoUpload(t.db, unnamed(org), older.id, refused)).toBe(true);
    expect(await listVideoUploads(t.db, org, courseId)).toEqual([]);
    expect((await claimVideoGarbage(t.db, 100)).map(({ id }) => id)).toContain(older.id);
    expect((await videoRow(newer.id)).state).toBe('ready');
  });

  const url = 'https://example.test/other';
  it.each<[string, (courseId: string, itemId: string) => Promise<unknown>]>([
    [
      'another address',
      (_, id) => t.db.update(courseItems).set({ contentUrl: url }).where(eq(courseItems.id, id)),
    ],
    [
      'a link',
      (_, id) =>
        t.db
          .update(courseItems)
          .set({ ...LINK_ITEM, durationSeconds: null, completionPercent: null })
          .where(eq(courseItems.id, id)),
    ],
    [
      'a package',
      (courseId, itemId) =>
        addScormPackage(t.db, unnamed(org), { ...newPackage(courseId), target: { itemId } }),
    ],
  ])('keeps %s', async (_, change) => {
    const { courseId, ids } = await aModule([VIDEO_ITEM]);
    const upload = await completing(courseId, { itemId: ids[0] });
    await change(courseId, ids[0]);
    const before = await itemRow(ids[0]);
    expect(await attach(upload.id)).toEqual({ status: 'item_changed' });
    expect(await itemRow(ids[0])).toEqual(before);
  });

  it('keeps a newer choice in its tool, at the same address', async () => {
    const { id: ltiToolId } = await seedLtiTool(t.db, org);
    const chosen = {
      kind: 'lti',
      contentUrl: 'https://tool.example.test/launch',
      completionRule: 'tool_reports',
      ltiToolId,
      ltiParams: '{"chapter":"1"}',
    } as const;
    const { courseId, ids } = await aModule([chosen]);
    const target = { itemId: ids[0] };
    const upload = await completing(courseId, target);
    const ltiParams = '{"chapter":"2"}';
    await t.db.update(courseItems).set({ ltiParams }).where(eq(courseItems.id, ids[0]));

    expect(await attach(upload.id)).toEqual({ status: 'item_changed' });
    expect(await itemRow(ids[0])).toMatchObject({ kind: 'lti', ltiParams, videoId: null });
    // One that began after that knows the choice it replaces.
    const late = await completing(courseId, target);
    expect(await attach(late.id)).toMatchObject({ status: 'attached' });
  });

  it('keeps an assessment whose skills were picked while the video was sent', async () => {
    const [before, since] = await seedSkills(2);
    const { courseId, ids } = await aModule([{ ...LINK_ITEM, activity: 'assessment' }]);
    const target = { itemId: ids[0] };
    const pick = (skillId: string) =>
      t.db
        .insert(schema.assessmentSkills)
        .values({ organisationId: org, courseItemId: ids[0], skillId });
    await pick(before);
    const early = await completing(courseId, target);
    await pick(since);

    expect(await attach(early.id)).toEqual({ status: 'item_changed' });
    expect(await itemRow(ids[0])).toMatchObject({ kind: LINK_ITEM.kind, videoId: null });
    expect(await skillsOf(ids[0])).toHaveLength(2);

    // One that began with those skills shown replaces them, as the author chose.
    const late = await completing(courseId, target);
    expect(await attach(late.id)).toMatchObject({ status: 'attached' });
    expect(await skillsOf(ids[0])).toEqual([]);
  });

  it.each([
    ['a page', PAGE_ITEM],
    ['a package inside a page', SCORM_ITEM],
  ])('keeps %s that was written on, with its new text', async (_, values) => {
    const { pageId } = await seedPage(t.db, org);
    const { courseId, ids } = await aModule([{ ...values, pageId }]);
    const target = { itemId: ids[0] };
    const upload = await completing(courseId, target);
    const text = pageDoc('What a colleague wrote since');
    const page = { doc: text, pictureIds: [] };
    expect(await savePage(t.db, org, { id: pageId, revision: 1 }, page)).toMatchObject({
      status: 'saved',
    });

    expect(await attach(upload.id)).toEqual({ status: 'item_changed' });
    expect(await itemRow(ids[0])).toMatchObject({ kind: values.kind, pageId, videoId: null });
    const [kept] = await t.db.select().from(lessonPages).where(eq(lessonPages.id, pageId));
    expect(kept).toMatchObject({ doc: text, revision: 2 });
    // One that began after that knows the text it replaces.
    const late = await completing(courseId, target);
    expect(await attach(late.id)).toMatchObject({ status: 'attached' });
    expect(await itemRow(ids[0])).toMatchObject({ kind: 'video', videoId: late.id, pageId: null });
  });

  const VTT = 'WEBVTT\n\n00:00.000 --> 00:01.000\nCorrected\n';
  const write = (videoId: string, vtt = VTT) =>
    saveCaptions(t.db, unnamed(org), { videoId, language: 'en', vtt }, 10);
  const captionsOf = (videoId: string) =>
    t.db.select().from(videoCaptions).where(eq(videoCaptions.videoId, videoId));
  /** A lesson with an uploaded video that has captions. */
  async function captioned() {
    const { courseId, module, ids } = await aModule([VIDEO_ITEM]);
    const { video } = await attached(courseId, { itemId: ids[0] });
    await write(video.id, 'WEBVTT\n');
    return { courseId, module, itemId: ids[0], videoId: video.id };
  }

  it.each<[string, (videoId: string) => Promise<unknown>, number]>([
    ['new captions', (videoId) => write(videoId), 1],
    [
      'captions in one more language',
      (videoId) => saveCaptions(t.db, unnamed(org), { videoId, language: 'de', vtt: VTT }, 10),
      2,
    ],
    [
      'fewer captions',
      (videoId) => removeCaptions(t.db, unnamed(org), { videoId, language: 'en' }),
      0,
    ],
  ])('keeps its video when that has %s since', async (_, change, left) => {
    const { courseId, itemId, videoId } = await captioned();
    const upload = await completing(courseId, { itemId });
    await change(videoId);
    expect(await attach(upload.id)).toEqual({ status: 'item_changed' });
    expect(await itemRow(itemId)).toMatchObject({ videoId });

    await t.db
      .update(videos)
      .set({ readyAt: new Date(0) })
      .where(eq(videos.id, videoId));
    expect((await claimVideoGarbage(t.db, 100)).map(({ id }) => id)).not.toContain(videoId);
    expect(await captionsOf(videoId)).toHaveLength(left);
    // One that began after that knows the captions it replaces.
    const late = await completing(courseId, { itemId });
    expect(await attach(late.id)).toMatchObject({ status: 'attached', replacedVideoId: videoId });
  });

  it('is replaced when another lesson plays its video on, with the new captions', async () => {
    const { courseId, module, itemId, videoId } = await captioned();
    const other = await seedItem(t.db, module, 1, fileItem(videoId));
    const [first, last] = [
      await completing(courseId, { itemId }),
      await completing(courseId, { itemId: other }),
    ];
    await write(videoId);
    expect(await attach(first.id)).toMatchObject({ status: 'attached' });
    expect(await captionsOf(videoId)).toMatchObject([{ vtt: VTT }]);
    // Now nothing else plays it, so its captions would go with it.
    expect(await attach(last.id)).toEqual({ status: 'item_changed' });
  });

  it('is not replaced when only a deleted course plays its video on', async () => {
    const { courseId, itemId, videoId } = await captioned();
    const gone = await aModule([fileItem(videoId)]);
    await t.db.update(courses).set({ deletedAt: new Date() }).where(eq(courses.id, gone.courseId));
    const upload = await completing(courseId, { itemId });
    await write(videoId);
    expect(await attach(upload.id)).toEqual({ status: 'item_changed' });
  });

  it('keeps a newer version of the package it had', async () => {
    const { courseId, ids } = await aModule([SCORM_ITEM]);
    const target = { itemId: ids[0] };
    const addPackage = () =>
      addScormPackage(t.db, unnamed(org), { ...newPackage(courseId), target });
    await addPackage();
    const early = await completing(courseId, target);
    await addPackage();
    expect(await attach(early.id)).toEqual({ status: 'item_changed' });
    const late = await completing(courseId, target);
    expect(await attach(late.id)).toMatchObject({ status: 'attached' });
  });

  it.each([
    ['a file', VIDEO_ITEM],
    ['another file', FILE_ITEM],
  ])('keeps %s', async (_, first) => {
    const holding = async () => ({ ...FILE_ITEM, fileId: await seedLessonFile(t.db, org) });
    const { courseId, ids } = await aModule([first === FILE_ITEM ? await holding() : first]);
    const early = await completing(courseId, { itemId: ids[0] });
    const newer = { ...(await holding()), durationSeconds: null, completionPercent: null };
    await t.db.update(courseItems).set(newer).where(eq(courseItems.id, ids[0]));
    expect(await attach(early.id)).toEqual({ status: 'item_changed' });
    expect(await itemRow(ids[0])).toMatchObject({ kind: 'file', fileId: newer.fileId });
    const late = await completing(courseId, { itemId: ids[0] });
    expect(await attach(late.id)).toMatchObject({ status: 'attached' });
    expect(await itemRow(ids[0])).toMatchObject({ videoId: late.id, fileId: null });
  });

  it('is replaced all the same when only its title, its place or another item changed', async () => {
    const { courseId, module, ids } = await aModule([VIDEO_ITEM, VIDEO_ITEM]);
    const upload = await completing(courseId, { itemId: ids[0] });
    await attached(courseId, { itemId: ids[1] });
    const saved = await saveCourseModules(t.db, unnamed(org), {
      courseId,
      revision: 1,
      modules: [
        {
          id: module.id,
          title: 'One',
          items: [
            { id: ids[1], title: 'First', description: null },
            { id: ids[0], title: 'Renamed', description: null },
          ],
        },
      ],
    });
    expect(saved.status).toBe('saved');
    expect(await attach(upload.id)).toMatchObject({ status: 'attached' });
    expect(await itemRow(ids[0])).toMatchObject({ title: 'Renamed', videoId: upload.id });
  });

  it('is replaced after a save of its address that is only written out in full', async () => {
    const at = (contentUrl: string) => ({ ...VIDEO_ITEM, contentUrl });
    const { courseId, ids } = await aModule([at('https://example.test')]);
    const upload = await completing(courseId, { itemId: ids[0] });
    const { contentUrl } = at('https://example.test/');
    await t.db.update(courseItems).set({ contentUrl }).where(eq(courseItems.id, ids[0]));
    expect(await attach(upload.id)).toMatchObject({ status: 'attached' });
  });

  it('is not replaced by an upload that does not know what the item held', async () => {
    const { courseId, ids } = await aModule([VIDEO_ITEM]);
    const upload = await seedVideo(t.db, org, courseId, { state: 'completing', itemId: ids[0] });
    expect(await attach(upload.id)).toEqual({ status: 'item_changed' });
  });
});

// One rule for a course as a whole, whichever of its two addresses an upload was sent to.
describe('an upload to the one item of a course without modules', () => {
  const link = (contentUrl: string) =>
    ({ content: { kind: 'link', completionRule: 'on_confirm', contentUrl } }) as const;
  const save = async (courseId: string, contentUrl: string) =>
    (await updateCourse(t.db, unnamed(org), courseId, link(contentUrl))).status;

  it('ends when the course is given something else to open', async () => {
    const courseId = await seedCourse(t.db, org, { published: false });
    const upload = await completing(courseId, { itemId: courseId });
    expect(await save(courseId, 'https://example.test/new')).toBe('updated');
    expect(await attach(upload.id)).toEqual({ status: 'not_completing' });
    const [course] = await t.db.select().from(courses).where(eq(courses.id, courseId));
    expect(course).toMatchObject({ contentUrl: 'https://example.test/new', videoId: null });
  });

  it('is what the course plays when it is the last of two to finish', async () => {
    const courseId = await seedCourse(t.db, org, { published: false });
    const target = { itemId: courseId };
    const [first, second] = [
      await completing(courseId, target),
      await completing(courseId, target),
    ];
    expect(await attach(second.id)).toMatchObject({ status: 'attached' });
    expect(await attach(first.id)).toMatchObject({ status: 'attached' });
    const [course] = await t.db.select().from(courses).where(eq(courses.id, courseId));
    expect(course.videoId).toBe(first.id);
  });

  it('does not take the place of what the item got once the course was divided', async () => {
    const courseId = await seedCourse(t.db, org, { published: false });
    const upload = await completing(courseId, { itemId: courseId });
    const items = [{ id: courseId, title: 'A', description: null }];
    const modules = [{ id: courseId, title: 'One', items }];
    await saveCourseModules(t.db, unnamed(org), { courseId, revision: 0, modules });
    const newer = await attached(courseId, { itemId: courseId });
    expect(await attach(upload.id)).toEqual({ status: 'item_changed' });
    expect(await itemRow(courseId)).toMatchObject({ videoId: newer.video.id });
  });
});

describe('people in the middle of an item whose file is replaced', () => {
  async function watched(done: boolean) {
    const first = await seedVideo(t.db, org, null, READY);
    const who = await seedInModules(t.db, org, [fileItem(first.id), LINK_ITEM]);
    const [itemId] = who.items;
    const launched = await launchItem(t.db, { ...who, itemId });
    if (launched.status !== 'launched') {
      throw new Error(launched.status);
    }
    const { attempt, launchId } = launched;
    await ageAttempt(t.db, attempt.id, 90);
    const report = { ...who, attemptId: attempt.id, launchId };
    await reportProgress(t.db, { ...report, watchedSeconds: 80, positionSeconds: 80 });
    if (done) {
      const finished = { completedAt: new Date(), progress: 1 };
      await t.db.update(attempts).set(finished).where(eq(attempts.id, attempt.id));
    }
    const before = async () => {
      const outline = await findMyOutline(t.db, who);
      return outline.status === 'found' ? outline.outline.modules[0].items[0] : undefined;
    };
    return { who, itemId, before };
  }

  it('start the new one from its beginning, and keep the time they spent', async () => {
    const { who, itemId, before } = await watched(false);
    expect(await before()).toMatchObject({ video: { uploaded: true, resumeAtSeconds: 80 } });
    const { video } = await attached(who.courseId, { itemId });
    expect(await before()).toMatchObject({ video: { uploaded: true, resumeAtSeconds: 0 } });
    const launched = await launchItem(t.db, { ...who, itemId });
    expect(launched).toMatchObject({
      status: 'launched',
      item: { videoId: video.id },
      attempt: { positionSeconds: 0, timeSpentSeconds: 80, completedAt: null },
    });
    const events = launched.status === 'launched' ? launched.attempt.events : [];
    expect(events?.map(({ type }) => type)).toEqual(['video_replaced']);
  });

  it('stay finished when they were', async () => {
    const { who, itemId } = await watched(true);
    await attached(who.courseId, { itemId });
    const launched = await launchItem(t.db, { ...who, itemId });
    expect(launched.status === 'launched' && launched.attempt.completedAt).toBeInstanceOf(Date);
  });
});

it('puts an upload to a course in the course itself, also with people in the middle of it', async () => {
  const who = await seedFileEnrolment(t.db, org);
  const launched = await launchCourse(t.db, who);
  const attempt = launched.status === 'launched' ? launched.attempt.id : '';
  const place = { positionSeconds: 80, watchedSeconds: 80 };
  const launchId = launched.status === 'launched' ? launched.launchId : '';
  await ageAttempt(t.db, attempt, 90);
  await reportProgress(t.db, { ...who, attemptId: attempt, launchId, ...place });

  const upload = await seedVideo(t.db, org, who.courseId, { state: 'completing' });
  expect(await attach(upload.id)).toMatchObject({
    status: 'attached',
    itemId: null,
    replacedVideoId: who.videoId,
    course: { id: who.courseId, videoId: upload.id, hasModules: false, durationSeconds: 300 },
  });
  expect(await findAttachedItem(t.db, org, upload.id)).toBeUndefined();
  expect(await t.db.$count(courseItems, eq(courseItems.courseId, who.courseId))).toBe(0);
  expect(await launchCourse(t.db, who)).toMatchObject({
    status: 'launched',
    attempt: { id: attempt, positionSeconds: 0, timeSpentSeconds: 80 },
  });
});
