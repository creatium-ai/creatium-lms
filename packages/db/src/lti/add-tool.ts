import { eq } from 'drizzle-orm';
import { recordAudit, type Transaction } from '../audit.js';
import { idOfTry } from '../made-by-try.js';
import { openScene } from '../people/change.js';
import { type PeopleActor, type PeoplePolicy } from '../people/types.js';
import { ltiTools } from '../schema.js';
import { type Database } from '../sign-in.js';
import { type LtiToolRow, type LtiToolValues } from './tools.js';

/**
 * A try that arrives again writes nothing: the tool may have been changed since, also by its own
 * admin. Held, so that a change or removal being saved is over and seen.
 */
async function addedBefore(tx: Transaction, id: string): Promise<LtiToolRow | 'removed'> {
  const [tool] = await tx.select().from(ltiTools).where(eq(ltiTools.id, id)).for('update');
  return tool.removedAt ? 'removed' : tool;
}

/**
 * Undefined: the actor may not. With an `addKey`, sending it again registers no second tool and
 * answers the one that is there. `removed`: the tool of this key was registered, and removed since.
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
      .onConflictDoNothing()
      .returning();
    return tool ? recordRegistered(tx, actor, tool) : addedBefore(tx, id as string);
  });
}

/** A new tool, for a caller that has looked whether the actor may. */
export async function registerLtiTool(
  tx: Transaction,
  actor: PeopleActor,
  values: LtiToolValues,
): Promise<LtiToolRow> {
  const { organisationId } = actor;
  const [tool] = await tx
    .insert(ltiTools)
    .values({ ...values, organisationId })
    .returning();
  return recordRegistered(tx, actor, tool);
}

async function recordRegistered(
  tx: Transaction,
  actor: PeopleActor,
  tool: LtiToolRow,
): Promise<LtiToolRow> {
  const about = { targetId: tool.id, details: {} };
  await recordAudit(tx, actor, { action: 'lti_tool.registered', ...about });
  if (tool.roster !== 'off') {
    // Who let a tool read lists of people is looked for by this, also when it was so from the start.
    const details = { changed: ['roster' as const] };
    await recordAudit(tx, actor, { action: 'lti_tool.changed', targetId: tool.id, details });
  }
  return tool;
}
