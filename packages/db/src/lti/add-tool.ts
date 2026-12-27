import { eq } from 'drizzle-orm';
import { recordAudit, type Transaction } from '../audit.js';
import { idOfTry, recordOfTry } from '../made-by-try.js';
import { openScene } from '../people/change.js';
import { type PeopleActor, type PeoplePolicy } from '../people/types.js';
import { ltiTools } from '../schema.js';
import { type Database } from '../sign-in.js';
import { writeTool, type LtiToolRow, type LtiToolValues } from './tools.js';

/**
 * A try that arrives again, with the tool held until it is written: a colleague's change or removal
 * is either over and seen here, or waits for this one.
 */
async function addedBefore(
  tx: Transaction,
  actor: PeopleActor,
  id: string,
  sent: LtiToolValues,
): Promise<LtiToolRow | 'removed'> {
  const [tool] = await tx.select().from(ltiTools).where(eq(ltiTools.id, id)).for('update');
  if (tool.removedAt) {
    return 'removed';
  }
  const { others } = await recordOfTry(tx, actor, 'lti_tool', id);
  return others ? tool : writeTool(tx, actor, tool, sent);
}

/**
 * Undefined: the actor may not. With an `addKey`, sending it again registers no second tool: what
 * was sent last holds, unless somebody else has changed the tool since. `removed`: the tool of this
 * key was registered, and removed since.
 */
export function createLtiTool(
  db: Database,
  actor: PeopleActor,
  policy: PeoplePolicy,
  { addKey, ...values }: LtiToolValues & { addKey?: string },
): Promise<LtiToolRow | 'removed' | undefined> {
  const id = addKey === undefined ? undefined : idOfTry('lti-tool', actor, addKey);
  return db.transaction(async (tx) => {
    if (!(await openScene(tx, actor, policy))) {
      return undefined;
    }
    const [tool] = await tx
      .insert(ltiTools)
      .values({ ...values, id, organisationId: actor.organisationId })
      .onConflictDoNothing({ target: ltiTools.id })
      .returning();
    if (!tool) {
      return addedBefore(tx, actor, id as string, values);
    }
    const about = { targetId: tool.id, details: {} };
    await recordAudit(tx, actor, { action: 'lti_tool.registered', ...about });
    return tool;
  });
}
