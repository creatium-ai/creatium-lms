import { isDeepStrictEqual } from 'node:util';
import { eq } from 'drizzle-orm';
import { type LtiToolField } from '../audit-lti.js';
import { recordAudit, type Transaction } from '../audit.js';
import { type PeopleActor } from '../people/types.js';
import { ltiTools } from '../schema.js';
import { dropTokens } from './drop-tokens.js';

export type LtiToolRow = typeof ltiTools.$inferSelect;
export type LtiToolValues = Pick<
  typeof ltiTools.$inferInsert,
  | 'name'
  | 'loginUrl'
  | 'redirectUris'
  | 'jwksUrl'
  | 'publicJwk'
  | 'targetLinkUri'
  | 'deepLinkUrl'
  | 'custom'
  | 'allowedFields'
  | 'roster'
>;

export const TOOL_FIELDS: readonly LtiToolField[] = [
  'name',
  'loginUrl',
  'redirectUris',
  'jwksUrl',
  'publicJwk',
  'targetLinkUri',
  'deepLinkUrl',
  'custom',
  'allowedFields',
  'roster',
];
const KEY_FIELDS: readonly LtiToolField[] = ['jwksUrl', 'publicJwk'];

export function changedFields(before: LtiToolRow, changes: Partial<LtiToolValues>): LtiToolField[] {
  return TOOL_FIELDS.filter(
    (field) => field in changes && !isDeepStrictEqual(changes[field], before[field]),
  );
}

/** Writes what differs from the tool as it is held. The caller has locked its row. */
export async function writeTool(
  tx: Transaction,
  actor: PeopleActor,
  before: LtiToolRow,
  changes: Partial<LtiToolValues>,
): Promise<LtiToolRow> {
  const { id } = before;
  const changed = changedFields(before, changes);
  if (changed.length === 0) {
    return before;
  }
  const [tool] = await tx.update(ltiTools).set(changes).where(eq(ltiTools.id, id)).returning();
  if (changed.some((field) => KEY_FIELDS.includes(field))) {
    // They were given on the old key's word.
    await dropTokens(tx, id);
  }
  await recordAudit(tx, actor, { action: 'lti_tool.changed', targetId: id, details: { changed } });
  return tool;
}
