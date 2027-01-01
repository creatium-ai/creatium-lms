import { and, eq, sql } from 'drizzle-orm';
import { type AuditActor, recordAudit, type Transaction } from '../../audit.js';
import * as schema from '../../schema.js';
import { type Database } from '../../sign-in.js';
import { type CourseChangeResult, type CourseRow } from '../authoring.js';
import { settleCourse } from '../items/total.js';
import { notDeleted } from '../not-deleted.js';
import { readModules } from './read.js';
import { lessonsWithoutTool } from './tools.js';
import { canBePublished, isAllHidden } from './publishable.js';
import { closedItem, type NamedItem } from './values.js';

const { courses } = schema;

/**
 * `modules_changed`: they are not the ones that were seen. `not_openable`: learners could not open
 * this item, so nobody could finish the course.
 * `tool_removed`: the same, as the tool of this item is gone. `finished` is how many people
 * publishing finished, left out when nobody.
 */
export type PublishResult =
  | { status: 'updated'; course: CourseRow; finished?: number }
  | Exclude<CourseChangeResult, { status: 'updated' }>
  | { status: 'modules_changed' }
  /** Learners would see none of its lessons. */
  | { status: 'shown_lesson' }
  | { status: 'not_openable' | 'tool_removed'; item: NamedItem };

/** Whether the course is made of something else than what was seen. Not known: no. */
export const isUnseen = ({ modulesRevision }: CourseRow, seen: number | undefined): boolean =>
  seen !== undefined && seen !== modulesRevision;

/** Publishing can leave the module revision unchanged. Check both under the course lock. */
export function appendRefusal(course: CourseRow, revision?: number, wasPublished?: boolean) {
  if (isUnseen(course, revision)) {
    return { status: 'modules_changed' } as const;
  }
  return course.published && wasPublished === false
    ? ({ status: 'published_meanwhile' } as const)
    : undefined;
}

/** What a course of one part answers without a change: it is another than was seen, or so already. */
export function asItIs(
  found: CourseRow,
  published: boolean,
  seen?: number,
): PublishResult | undefined {
  if (published && isUnseen(found, seen)) {
    return { status: 'modules_changed' };
  }
  return found.published === published ? { status: 'updated', course: found } : undefined;
}

/**
 * Holds a course whose items may change, to the end. The enrolment rules lock comes first, as
 * `settleCourse` asks: a rule being applied takes the two in this order. A new rule names the
 * course before it takes that lock, and this lets it: no key of the course changes here.
 * Deleting it asks for `update`: only that makes a new enrolment wait, which names the course too.
 */
export async function holdForItems(
  tx: Transaction,
  organisationId: string,
  courseId: string,
  strength: 'no key update' | 'update' = 'no key update',
): Promise<CourseRow | undefined> {
  await tx.execute(sql`select enrolment_rules_lock(${organisationId})`);
  const [course] = await tx
    .select()
    .from(courses)
    .where(and(eq(courses.id, courseId), eq(courses.organisationId, organisationId), notDeleted))
    .for(strength);
  return course;
}

async function refusalOf(
  tx: Transaction,
  course: CourseRow,
  seen: number | undefined,
): Promise<PublishResult | undefined> {
  if (isUnseen(course, seen)) {
    return { status: 'modules_changed' };
  }
  const { modules } = await readModules(tx, course);
  const closed = course.hasModules && closedItem(modules);
  if (closed) {
    return { status: 'not_openable', item: closed };
  }
  if (isAllHidden(modules)) {
    return { status: 'shown_lesson' };
  }
  if (!course.hasModules || !canBePublished(modules)) {
    return { status: 'not_launchable' };
  }
  const item = (await lessonsWithoutTool(tx, course.organisationId, modules)).at(0);
  return item && { status: 'tool_removed', item };
}

/** Publishes a course made of modules, as it was `seen`, once every item in it can be opened. */
export const publishModules = (
  db: Database,
  actor: AuditActor,
  courseId: string,
  seen?: number,
): Promise<PublishResult> =>
  db.transaction(async (tx) => {
    const held = await holdForItems(tx, actor.organisationId, courseId);
    if (!held) {
      return { status: 'not_found' };
    }
    const refused = await refusalOf(tx, held, seen);
    if (refused) {
      return refused;
    }
    const [course] = await tx
      .update(courses)
      .set({ published: true, updatedAt: sql`now()` })
      .where(eq(courses.id, courseId))
      .returning();
    if (!held.published) {
      await recordAudit(tx, actor, {
        action: 'course.published',
        targetId: courseId,
        details: {},
      });
    }
    // Items may have been added or taken out since people last learned here.
    const finished = await settleCourse(tx, courseId);
    return { status: 'updated', course, ...(finished > 0 && { finished }) };
  });
