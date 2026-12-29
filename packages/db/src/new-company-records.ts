import { recordAudit, type AuditActor, type Transaction } from './audit.js';

/** The first lines in the log of a company that somebody made: itself, its first person, their role. */
export const recordNewCompany = (
  tx: Transaction,
  actor: AuditActor,
  personId: string,
  role: string,
): Promise<void> =>
  recordAudit(tx, actor, [
    { action: 'organisation.created', targetId: actor.organisationId, details: {} },
    { action: 'person.created', targetId: personId, details: {} },
    { action: 'role.given', targetId: personId, details: { role } },
  ]);
