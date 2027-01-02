import { and, eq, inArray, sql } from 'drizzle-orm';
import { type PgColumn } from 'drizzle-orm/pg-core';
import { addCourseSkills } from '../../assessment-skills.js';
import { type Transaction } from '../../audit.js';
import * as schema from '../../schema.js';
import { type CourseRow } from '../authoring.js';
import { NO_CONTENT } from '../content-values.js';
import { keepRules, rulesToKeep } from '../people-rules/taken-out.js';
import { type ModulePlan } from './plan.js';
import { type ReadItem } from './read.js';

const {
  assessmentSkills,
  cmi5Packages,
  courseItems,
  courseModules,
  courses,
  learnerNotes,
  scormPackages,
} = schema;

type Owner = Pick<CourseRow, 'id' | 'organisationId'>;

const sent = (column: PgColumn) => sql.raw(`excluded."${column.name}"`);

const CONTENT = [
  courseItems.kind,
  courseItems.contentUrl,
  courseItems.completionRule,
  courseItems.completionPercent,
  courseItems.durationSeconds,
  courseItems.launchTargetId,
  courseItems.ltiToolId,
  courseItems.ltiParams,
  courseItems.activity,
  courseItems.openIn,
  courseItems.mayRecord,
  courseItems.pageId,
  courseItems.fileId,
  courseItems.moreFileIds,
  courseItems.videoId,
  courseItems.questionSet,
  courseItems.collection,
  courseItems.instructions,
  courseItems.handInWays,
  courseItems.peerReview,
  courseItems.poll,
];

// With other content it is no longer the one copied from the library. The editor says the same of
// an item that was not saved yet, so the count does not depend on when it was changed.
const stillCopied = (changed: string[]) => sql`case
  when ${inArray(courseItems.id, changed)} then null
  when (${sql.join(CONTENT, sql`, `)})
    is not distinct from (${sql.join(CONTENT.map(sent), sql`, `)})
  then ${courseItems.libraryItemId}
end`;

const ownedBy = ({ id, organisationId }: Owner) => ({ organisationId, courseId: id });

/**
 * Turns a course into one made of modules: what it held becomes one item in one module, both under
 * the course's own id, and its packages and the notes on it go with the item.
 */
export async function divide(
  tx: Transaction,
  course: CourseRow,
  held: ReadItem | undefined,
): Promise<void> {
  const { id, title } = course;
  const mine = eq(courses.id, id);
  await tx
    .update(courses)
    .set({ ...NO_CONTENT, hasModules: true })
    .where(mine);
  if (!held) {
    return;
  }
  const { started: _started, answered: _answered, ...item } = held;
  const place = { ...ownedBy(course), position: 0 };
  await tx.insert(courseModules).values({ ...place, id, title });
  await tx.insert(courseItems).values({ ...place, ...item, moduleId: id });
  await tx.update(scormPackages).set({ itemId: id }).where(eq(scormPackages.courseId, id));
  await tx.update(cmi5Packages).set({ itemId: id }).where(eq(cmi5Packages.courseId, id));
  await tx.update(learnerNotes).set({ itemId: id }).where(eq(learnerNotes.courseId, id));
}

async function writeModules(tx: Transaction, course: Owner, plan: ModulePlan): Promise<void> {
  const rows = [...plan.modules.added, ...plan.modules.changed];
  if (rows.length === 0) {
    return;
  }
  await tx
    .insert(courseModules)
    .values(rows.map((row) => ({ ...row, ...ownedBy(course) })))
    .onConflictDoUpdate({
      target: courseModules.id,
      set: {
        title: sent(courseModules.title),
        hidden: sent(courseModules.hidden),
        opensAt: sent(courseModules.opensAt),
        opensAfterDays: sent(courseModules.opensAfterDays),
        opensWhen: sent(courseModules.opensWhen),
        opensFor: sent(courseModules.opensFor),
        textBelow: sent(courseModules.textBelow),
        position: sent(courseModules.position),
        updatedAt: sql`now()`,
      },
    });
}

/** What only a few kinds of lesson have. */
const SENT_TASK = {
  questionSet: sent(courseItems.questionSet),
  collection: sent(courseItems.collection),
  instructions: sent(courseItems.instructions),
  handInWays: sent(courseItems.handInWays),
  peerReview: sent(courseItems.peerReview),
  poll: sent(courseItems.poll),
};

/** Where an item is, and what is said about it. */
const PLACED = {
  moduleId: sent(courseItems.moduleId),
  position: sent(courseItems.position),
  optional: sent(courseItems.optional),
  hidden: sent(courseItems.hidden),
  opensAt: sent(courseItems.opensAt),
  opensAfterDays: sent(courseItems.opensAfterDays),
  groupMode: sent(courseItems.groupMode),
  groupSetId: sent(courseItems.groupSetId),
  opensWhen: sent(courseItems.opensWhen),
  opensFor: sent(courseItems.opensFor),
  title: sent(courseItems.title),
  description: sent(courseItems.description),
  textAbove: sent(courseItems.textAbove),
};

async function writeItems(tx: Transaction, course: Owner, plan: ModulePlan): Promise<void> {
  const rows = [...plan.items.added, ...plan.items.changed];
  if (rows.length === 0) {
    return;
  }
  await tx
    .insert(courseItems)
    .values(
      rows.map(({ skillIds: _ids, skillsChanged: _changed, ...row }) => ({
        ...row,
        ...ownedBy(course),
      })),
    )
    .onConflictDoUpdate({
      target: courseItems.id,
      set: {
        ...PLACED,
        kind: sent(courseItems.kind),
        contentUrl: sent(courseItems.contentUrl),
        completionRule: sent(courseItems.completionRule),
        completionPercent: sent(courseItems.completionPercent),
        durationSeconds: sent(courseItems.durationSeconds),
        launchTargetId: sent(courseItems.launchTargetId),
        ltiToolId: sent(courseItems.ltiToolId),
        ltiParams: sent(courseItems.ltiParams),
        activity: sent(courseItems.activity),
        openIn: sent(courseItems.openIn),
        mayRecord: sent(courseItems.mayRecord),
        pageId: sent(courseItems.pageId),
        fileId: sent(courseItems.fileId),
        moreFileIds: sent(courseItems.moreFileIds),
        videoId: sent(courseItems.videoId),
        ...SENT_TASK,
        libraryItemId: stillCopied(rows.filter((row) => row.skillsChanged).map((row) => row.id)),
        updatedAt: sql`now()`,
      },
    });
}

/** Kept, not deleted: `restoreItem` can bring them back. */
async function removeItems(
  tx: Transaction,
  course: Owner,
  removed: readonly string[],
): Promise<void> {
  if (removed.length > 0) {
    const ofCourse = eq(courseItems.courseId, course.id);
    await tx
      .update(courseItems)
      .set({ moduleId: null, removedAt: sql`now()` })
      .where(and(ofCourse, inArray(courseItems.id, [...removed])));
  }
}

/** Writes a plan. Modules are deleted last: one takes along the items that are still in it. */
export async function writePlan(tx: Transaction, course: Owner, plan: ModulePlan): Promise<void> {
  const rules = await rulesToKeep(tx, course.id, plan.items.removed);
  await writeModules(tx, course, plan);
  await writeItems(tx, course, plan);
  const { added } = plan.items;
  const changed = plan.items.changed.filter((item) => item.skillsChanged);
  // A soft removal keeps its skill links for restore; hard deletion cascades.
  const replaced = changed.map(({ id }) => id);
  if (replaced.length) {
    await tx.delete(assessmentSkills).where(inArray(assessmentSkills.courseItemId, replaced));
  }
  await addCourseSkills(tx, course.organisationId, [...changed, ...added]);
  await removeItems(tx, course, plan.items.removed);
  await keepRules(tx, rules);
  const { removed } = plan.modules;
  if (removed.length > 0) {
    const ofCourse = eq(courseModules.courseId, course.id);
    await tx.delete(courseModules).where(and(ofCourse, inArray(courseModules.id, removed)));
  }
}
