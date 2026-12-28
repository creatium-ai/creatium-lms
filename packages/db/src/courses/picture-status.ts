import { and, desc, eq, gt, isNotNull, lt, sql } from 'drizzle-orm';
import { type AuditActor } from '../audit.js';
import { madePictures } from '../schema.js';
import { type Database } from '../sign-in.js';

const previewCutoff = sql`now() - interval '30 minutes'`;

/** The daily count outlives temporary files. Several servers can run this at once. */
export async function sweepCoursePreviews(db: Database): Promise<void> {
  await db
    .update(madePictures)
    .set({ preview: null, previewOwner: null })
    .where(and(isNotNull(madePictures.preview), lt(madePictures.askedAt, previewCutoff)));
}

/** A manual result belongs to its requesting tab until it submits the regular upload on Save. */
export async function findCoursePreview(
  db: Database,
  actor: AuditActor,
  courseId: string,
  orderId: string,
): Promise<Buffer | undefined> {
  if (!actor.id) {
    return undefined;
  }
  const [row] = await db
    .select({ preview: madePictures.preview })
    .from(madePictures)
    .where(
      and(
        eq(madePictures.organisationId, actor.organisationId),
        eq(madePictures.courseId, courseId),
        eq(madePictures.id, orderId),
        eq(madePictures.previewOwner, actor.id),
        gt(madePictures.askedAt, previewCutoff),
      ),
    );
  return row?.preview ?? undefined;
}

export interface MadePictureRow {
  state: 'making' | 'made' | 'failed';
  problem: string | null;
}

/** How the last picture made for a course went. Undefined when none was, or it is a week ago. */
export async function findMadePicture(
  db: Database,
  organisationId: string,
  courseId: string,
  orderId?: string,
): Promise<MadePictureRow | undefined> {
  const isOver = sql<boolean>`${madePictures.endsAt} < now()`;
  const [row] = await db
    .select({ state: madePictures.state, problem: madePictures.problem, isOver })
    .from(madePictures)
    .where(
      and(
        eq(madePictures.organisationId, organisationId),
        eq(madePictures.courseId, courseId),
        orderId ? eq(madePictures.id, orderId) : undefined,
      ),
    )
    .orderBy(desc(madePictures.askedAt))
    .limit(1);
  if (row?.state === 'making' && row.isOver) {
    return { state: 'failed', problem: 'unreachable' };
  }
  return row && { state: row.state, problem: row.problem };
}
