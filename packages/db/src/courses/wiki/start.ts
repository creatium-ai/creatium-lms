import { eq } from 'drizzle-orm';
import { recordAudit, type Transaction } from '../../audit.js';
import { holdOpenCompany } from '../../company-access.js';
import { startVersion } from '../../lesson-pages/versions.js';
import { openScene, stillAllowed } from '../../people/change.js';
import { type PeopleActor, type PeoplePolicy } from '../../people/types.js';
import { courseWikis, lessonPages } from '../../schema.js';
import { type Database } from '../../sign-in.js';
import { holdCourse } from '../announcements/create.js';
import { findCourseWiki, type CourseWikiRow } from './read.js';

export type StartWikiResult =
  { status: 'started'; wiki: CourseWikiRow } | { status: 'not_allowed' } | { status: 'not_found' };

/** An empty page for the course. When someone else starts one at the same time, theirs is kept. */
async function addWiki(tx: Transaction, actor: PeopleActor, courseId: string): Promise<void> {
  const { organisationId } = actor;
  const [page] = await tx
    .insert(lessonPages)
    .values({ organisationId, doc: { type: 'doc', content: [] } })
    .returning({ id: lessonPages.id });
  const added = await tx
    .insert(courseWikis)
    .values({ courseId, organisationId, pageId: page.id })
    .onConflictDoNothing({ target: courseWikis.courseId })
    .returning({ pageId: courseWikis.pageId });
  if (added.length === 0) {
    await tx.delete(lessonPages).where(eq(lessonPages.id, page.id));
    return;
  }
  await startVersion(tx, organisationId, page.id, actor.id);
  await recordAudit(tx, actor, {
    action: 'course.wiki_started',
    targetId: courseId,
    details: {},
  });
}

/** The page of the course to write on. Asked again, it answers the one that is there. */
export const startCourseWiki = (
  db: Database,
  actor: PeopleActor,
  policy: PeoplePolicy,
  courseId: string,
): Promise<StartWikiResult> =>
  db.transaction(async (tx) => {
    const scene = await openScene(tx, actor, policy);
    if (!scene) {
      return { status: 'not_allowed' };
    }
    const { organisationId } = actor;
    const course = await holdCourse(tx, organisationId, courseId);
    await holdOpenCompany(tx, organisationId, 'share');
    if (!(await stillAllowed(scene))) {
      return { status: 'not_allowed' };
    }
    if (!course) {
      return { status: 'not_found' };
    }
    const key = { organisationId, courseId };
    if (!(await findCourseWiki(tx, key))) {
      await addWiki(tx, actor, courseId);
    }
    const wiki = await findCourseWiki(tx, key);
    return wiki ? { status: 'started', wiki } : { status: 'not_found' };
  });
