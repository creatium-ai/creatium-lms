import { type AuditActor, recordAudit, type Transaction } from '../audit.js';
import { courses } from '../schema.js';
import { contentColumns, withLiveTool, type CourseContentValues } from './content-values.js';

export interface NewCourse {
  title: string;
  description: string | null;
  objectives?: string[];
  category?: string | null;
  content: CourseContentValues | null;
  thumbnailUrl?: string | null;
  coverPhoto?: string | null;
  inOrder?: boolean;
  outlineLayout?: (typeof courses.$inferInsert)['outlineLayout'];
}

/**
 * Adds the course and its record. `no_such_tool`: the content names a tool that is not registered
 * or was removed. `there`: a course has this id already.
 */
export async function insertCourse(
  tx: Transaction,
  actor: AuditActor,
  { content, ...rest }: NewCourse,
  id?: string,
) {
  const { organisationId } = actor;
  const held = content && (await withLiveTool(tx, organisationId, content, actor.id));
  if (content && !held) {
    return 'no_such_tool';
  }
  const [course] = await tx
    .insert(courses)
    .values({ ...rest, id, organisationId, ...(held ? contentColumns(held) : {}) })
    // Not on the id alone: the other unique index can be the one that meets the other try.
    .onConflictDoNothing()
    .returning();
  if (!course) {
    return 'there';
  }
  await recordAudit(tx, actor, { action: 'course.created', targetId: course.id, details: {} });
  return course;
}
