import { type AuditActor, recordAudit, type Transaction } from '../audit.js';
import { covers } from '../courses/person-in-scope.js';
import { priorLearning as prior } from '../schema.js';
import { type Database } from '../sign-in.js';
import { type UnitScope } from '../unit-scope.js';
import { type PriorLearningKey, readPriorLearningFile, thisOne } from './read.js';

export interface PriorLearningDecision {
  /** Who the reviewer may reach. */
  scope: UnitScope;
  userId: string;
  id: string;
  decision: 'accept' | 'decline';
  reason?: string;
  /** What the reviewer saw. */
  revision: number;
}

/**
 * `own`: nobody reviews what they brought themselves. `changed`: it is another by now. `no_proof`:
 * there is neither a link nor a file to accept.
 */
export type PriorReviewResult = 'saved' | 'not_found' | 'own' | 'changed' | 'no_proof';

async function refusalOf(
  tx: Transaction,
  key: PriorLearningKey,
  { scope, decision, revision }: PriorLearningDecision,
): Promise<Exclude<PriorReviewResult, 'saved'> | undefined> {
  if (!(await covers(tx, scope, key.userId))) {
    return 'not_found';
  }
  const [found] = await tx
    .select({ link: prior.link, revision: prior.revision })
    .from(prior)
    .where(thisOne(key))
    .for('update');
  if (!found) {
    return 'not_found';
  }
  if (found.revision !== revision) {
    return 'changed';
  }
  if (decision === 'decline' || found.link !== null) {
    return undefined;
  }
  return (await readPriorLearningFile(tx, key)) ? undefined : 'no_proof';
}

/**
 * Accepts or declines what a person brought from elsewhere, also once more after another look. It
 * is all that changes: no course is completed, no certificate given and no skill level set.
 */
export async function reviewPriorLearning(
  db: Database,
  actor: AuditActor,
  asked: PriorLearningDecision,
): Promise<PriorReviewResult> {
  const { scope, userId, id, decision, reason = null, revision } = asked;
  if (actor.id === userId) {
    return 'own';
  }
  const key = { organisationId: actor.organisationId, userId, id };
  const isAccepted = decision === 'accept';
  return db.transaction(async (tx) => {
    const refused = await refusalOf(tx, key, { ...asked, scope });
    if (refused) {
      return refused;
    }
    await tx
      .update(prior)
      .set({
        state: isAccepted ? 'accepted' : 'declined',
        reason,
        reviewedBy: actor.id,
        reviewedAt: new Date(),
        revision: revision + 1,
      })
      .where(thisOne(key));
    await recordAudit(tx, actor, {
      action: isAccepted ? 'person.prior_learning_accepted' : 'person.prior_learning_declined',
      targetId: userId,
      details: { priorLearningId: id },
    });
    return 'saved';
  });
}
