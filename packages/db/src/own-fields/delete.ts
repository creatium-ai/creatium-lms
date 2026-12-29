import { type AuditActor, recordAudit } from '../audit.js';
import { ownFields } from '../schema.js';
import { type Database } from '../sign-in.js';
import { changingFields, refused } from './hold.js';
import { isField } from './read.js';
import { type OwnFieldDeletion } from './types.js';
import { peopleWith } from './use.js';

/**
 * Deletes a field with its choices, as long as nobody has a value in it. Whoever is giving somebody
 * one is waited for. `seen` is the revision the sender saw.
 */
export const deleteOwnField = (
  db: Database,
  actor: AuditActor,
  id: string,
  seen: number,
): Promise<OwnFieldDeletion> =>
  changingFields<OwnFieldDeletion>(db, actor.organisationId, async (tx) => {
    const mine = isField(actor.organisationId, id);
    const [field] = await tx.select().from(ownFields).where(mine).for('update');
    if (!field) {
      return refused('not_found');
    }
    if (seen !== field.revision) {
      return refused('changed');
    }
    const { name } = field;
    const people = await peopleWith(tx, id);
    if (people > 0) {
      return refused('in_use', [{ name, people }]);
    }
    await tx.delete(ownFields).where(mine);
    await recordAudit(tx, actor, { action: 'own_field.deleted', targetId: id, details: { name } });
    return { ok: true };
  });
