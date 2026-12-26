import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { deleteCourse, schema } from '@open-lms/db';
import {
  LINK_CONTENT,
  PAGE_ITEM,
  seedCaptions,
  seedCmi5Package,
  seedCourse,
  seedCourseFile,
  seedItem,
  seedModule,
  seedPage,
  seedScormPackage,
  seedVideo,
  unnamed,
} from '@open-lms/db/testing';
import { type Db, type Things } from './things.js';

/** What a deleted course takes along: each has the name a request knows its kind by. */
export type DeletedThings = Pick<
  Things,
  | 'course'
  | 'dividedCourse'
  | 'videoCourse'
  | 'ltiCourse'
  | 'playedCourse'
  | 'playedVideo'
  | 'module'
  | 'item'
  | 'page'
  | 'pagePicture'
  | 'pageItem'
  | 'itemPicture'
  | 'video'
>;

// Not a word any other thing has, so a search or a list that finds one stands out.
const DELETED = { title: 'Deleted course', category: 'Deleted category', published: false };

async function withPicture(db: Db, organisationId: string): Promise<string> {
  const id = await seedCourse(db, organisationId, DELETED);
  const version = randomUUID();
  const picture = { contentType: 'image/png', bytes: Buffer.from('deleted') } as const;
  await db
    .insert(schema.coursePictures)
    .values({ organisationId, courseId: id, version, ...picture });
  await db.update(schema.courses).set({ coverVersion: version }).where(eq(schema.courses.id, id));
  return id;
}

/** Made of modules: a link that came from the library, and a page with a picture. */
async function divided(db: Db, organisationId: string, libraryItemId: string) {
  const none = { kind: null, contentUrl: null, completionRule: null };
  const courseId = await seedCourse(db, organisationId, { ...DELETED, ...none });
  const module = await seedModule(db, { organisationId, courseId }, 0, 'Deleted module');
  const item = await seedItem(db, module, 0, { title: 'Deleted link', libraryItemId });
  const { pageId, pictureId } = await seedPage(db, organisationId, 'Deleted words');
  const pageItem = await seedItem(db, module, 1, { ...PAGE_ITEM, title: 'Deleted page', pageId });
  return {
    dividedCourse: courseId,
    module: module.id,
    item,
    pageItem,
    itemPicture: pictureId,
    page: pageId,
    pagePicture: pictureId,
  };
}

/** One of each kind of course, with all that hangs from it, deleted as an admin deletes it. */
export async function seedDeletedThings(
  db: Db,
  organisationId: string,
  { ltiTool, libraryItem }: Things,
): Promise<DeletedThings> {
  const linkCourse = () => seedCourse(db, organisationId, DELETED);
  const videoCourse = await linkCourse();
  const playedCourse = await linkCourse();
  const played = await seedCourseFile(db, organisationId, playedCourse);
  await seedCaptions(db, organisationId, played.id);
  const things = {
    course: await withPicture(db, organisationId),
    ...(await divided(db, organisationId, libraryItem)),
    videoCourse,
    video: (await seedVideo(db, organisationId, videoCourse, { storageUploadId: 'deleted' })).id,
    playedCourse,
    playedVideo: played.id,
    ltiCourse: await seedCourse(db, organisationId, {
      ...DELETED,
      ...LINK_CONTENT,
      kind: 'lti',
      ltiToolId: ltiTool,
      completionRule: 'tool_reports',
    }),
  };
  const scorm = await linkCourse();
  await seedScormPackage(db, organisationId, scorm);
  const cmi5 = await linkCourse();
  await seedCmi5Package(db, organisationId, cmi5);
  const { course, dividedCourse, ltiCourse } = things;
  const all = [course, dividedCourse, ltiCourse, videoCourse, playedCourse, scorm, cmi5];
  for (const id of all) {
    const result = await deleteCourse(db, unnamed(organisationId), id);
    if (result !== 'deleted') {
      throw new Error(`not deleted: ${result}`);
    }
  }
  return things;
}
