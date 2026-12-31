import { randomUUID } from 'node:crypto';
import { type AuditActor } from '../../audit.js';
import { type TestDb } from '../../__tests__/test-db.js';
import { createOwnField } from '../change.js';
import { type NewOwnField, type OwnFieldRow, type OwnFieldRules } from '../types.js';

export const RULES: OwnFieldRules = { limit: 3, isReserved: (_about, name) => name === 'Email' };

export const newField = (more: Partial<NewOwnField> = {}): NewOwnField => ({
  about: 'person',
  name: `Field ${randomUUID()}`,
  kind: 'text',
  isUnique: false,
  managersSee: false,
  ...more,
});

/** A field that was made, or why it was not as an error. */
export async function madeField(
  db: TestDb,
  actor: AuditActor,
  more: Partial<NewOwnField> = {},
  rules = RULES,
): Promise<OwnFieldRow> {
  const made = await createOwnField(db, actor, newField(more), rules);
  if (!made.ok) {
    throw new Error(made.refused);
  }
  return made.field;
}
