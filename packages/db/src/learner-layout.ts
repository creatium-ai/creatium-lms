import { eq } from 'drizzle-orm';
import { recordAudit, type AuditActor } from './audit.js';
import { holdOpenCompany } from './company-access.js';
import { organisations } from './schema.js';
import { type LearnerLayoutRow } from './schema/organisations.js';
import { type Database } from './sign-in.js';

/** Changes what is given, over `standard` when nothing was ever chosen. Records a real change. */
export async function saveLearnerLayout(
  db: Database,
  actor: AuditActor,
  change: Partial<LearnerLayoutRow>,
  standard: LearnerLayoutRow,
): Promise<void> {
  const { organisationId } = actor;
  await db.transaction(async (tx) => {
    // Two changes at once wait for each other, so neither takes the other away.
    await holdOpenCompany(tx, organisationId, 'no key update');
    const ofCompany = eq(organisations.id, organisationId);
    const [row] = await tx
      .select({ layout: organisations.learnerLayout })
      .from(organisations)
      .where(ofCompany);
    const before = { ...standard, ...row?.layout };
    const learnerLayout = { ...before, ...change };
    const fields = ['ground', 'text', 'spacing'] as const;
    if (fields.every((field) => learnerLayout[field] === before[field])) {
      return;
    }
    await tx.update(organisations).set({ learnerLayout }).where(ofCompany);
    await recordAudit(tx, actor, {
      action: 'brand.layout_changed',
      targetId: organisationId,
      details: {},
    });
  });
}
