import { and, desc, eq, sql } from 'drizzle-orm';
import { covers } from '../courses/person-in-scope.js';
import { priorLearning as prior, priorLearningFiles as files, users } from '../schema.js';
import { type Database } from '../sign-in.js';
import { type UnitScope } from '../unit-scope.js';

interface Owner {
  organisationId: string;
  userId: string;
}
/** One certificate, and whose it has to be. */
export interface PriorLearningKey extends Owner {
  id: string;
}

type Stored = typeof prior.$inferSelect;
type StoredFile = typeof files.$inferSelect;

export type PriorLearningRow = Omit<
  Stored,
  'organisationId' | 'userId' | 'reviewedBy' | 'updatedAt'
> & {
  /** The name of the reviewer. */
  reviewedBy: string | null;
  file: { type: StoredFile['contentType']; bytes: number } | null;
};
export type PriorLearningFile = Pick<StoredFile, 'contentType' | 'bytes'>;

export const ofPerson = ({ organisationId, userId }: Owner) =>
  and(eq(prior.organisationId, organisationId), eq(prior.userId, userId));
export const thisOne = (key: PriorLearningKey) => and(eq(prior.id, key.id), ofPerson(key));

/** What a person brought from elsewhere, the newest first. Their own look at it. */
export async function listPriorLearning(
  db: Database,
  owner: Owner,
  limit: number,
): Promise<PriorLearningRow[]> {
  const rows = await db
    .select({
      id: prior.id,
      title: prior.title,
      issuer: prior.issuer,
      issuedOn: prior.issuedOn,
      expiresOn: prior.expiresOn,
      link: prior.link,
      state: prior.state,
      reason: prior.reason,
      reviewedBy: users.displayName,
      reviewedAt: prior.reviewedAt,
      revision: prior.revision,
      createdAt: prior.createdAt,
      type: files.contentType,
      // Only how large it is: the file itself is read when somebody opens it.
      bytes: sql<number | null>`octet_length(${files.bytes})`,
    })
    .from(prior)
    .leftJoin(files, eq(files.priorLearningId, prior.id))
    .leftJoin(
      users,
      and(eq(users.id, prior.reviewedBy), eq(users.organisationId, prior.organisationId)),
    )
    .where(ofPerson(owner))
    .orderBy(desc(prior.createdAt), prior.id)
    .limit(limit);
  return rows.map(({ type, bytes, ...row }) => ({
    ...row,
    file: type === null || bytes === null ? null : { type, bytes },
  }));
}

export interface PersonPriorLearningFound {
  items: PriorLearningRow[];
  canReview: boolean;
}

/**
 * The same for a reviewer. Undefined for a person the scope does not cover.
 * `changes` is whose certificates the reader may review, which can be fewer people than they read
 * about.
 */
export async function listPriorLearningOf(
  db: Database,
  scope: UnitScope,
  userId: string,
  limit: number,
  changes?: UnitScope,
): Promise<PersonPriorLearningFound | undefined> {
  if (!(await covers(db, scope, userId))) {
    return undefined;
  }
  const [items, canReview] = await Promise.all([
    listPriorLearning(db, { organisationId: scope.organisationId, userId }, limit),
    changes ? covers(db, changes, userId) : false,
  ]);
  return { items, canReview };
}

/** Undefined when there is none, or it is somebody else's. */
export async function readPriorLearningFile(
  db: Database,
  { organisationId, userId, id }: PriorLearningKey,
): Promise<PriorLearningFile | undefined> {
  const [file] = await db
    .select({ contentType: files.contentType, bytes: files.bytes })
    .from(files)
    .where(
      and(
        eq(files.priorLearningId, id),
        eq(files.userId, userId),
        eq(files.organisationId, organisationId),
      ),
    );
  return file;
}

export async function readPriorLearningFileOf(
  db: Database,
  scope: UnitScope,
  { userId, id }: Omit<PriorLearningKey, 'organisationId'>,
): Promise<PriorLearningFile | undefined> {
  return (await covers(db, scope, userId))
    ? readPriorLearningFile(db, { organisationId: scope.organisationId, userId, id })
    : undefined;
}
