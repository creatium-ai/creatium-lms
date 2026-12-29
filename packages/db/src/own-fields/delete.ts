import { type AuditActor, recordAudit } from '../audit.js';
import { ownFields } from '../schema.js';
import { type Database } from '../sign-in.js';
import { changingFields, refused } from './hold.js';
import { isField } from './read.js';
import { type OwnFieldDeletion, type OwnFieldSeenBefore } from './types.js';
import { areAsSeen, counted, holdersOf } from './use.js';

/**
 * Deletes a field with its choices and whatever people have in it, when they are the people the sender
 * saw. Whoever is giving somebody a value in it is waited for, and counted.
 */
export const deleteOwnField = (
  db: Database,
  actor: AuditActor,
  id: string,
  seen: OwnFieldSeenBefore,
): Promise<OwnFieldDeletion> =>
  changingFields<OwnFieldDeletion>(db, actor.organisationId, async (tx) => {
    const mine = isField(actor.organisationId, id);
    const [field] = await tx.select().from(ownFields).where(mine).for('update');
    if (!field) {
      return refused('not_found');
    }
    if (seen.revision !== field.revision) {
      return refused('changed');
    }
    const { name } = field;
    const held = await holdersOf(tx, id);
    if (!areAsSeen(held, seen.peopleHash)) {
      return refused('in_use', { ...held, inUse: [{ name, people: held.people }] });
    }
    await tx.delete(ownFields).where(mine);
    const details = { name, ...counted(held) };
    await recordAudit(tx, actor, { action: 'own_field.deleted', targetId: id, details });
    return { ok: true };
  });
