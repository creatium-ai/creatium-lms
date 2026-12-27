import { eq } from 'drizzle-orm';
import { recordAudit } from '../audit.js';
import { idOfTry, recordOfTry } from '../made-by-try.js';
import { openScene } from '../people/change.js';
import { type PeopleActor, type PeoplePolicy } from '../people/types.js';
import { ltiTools } from '../schema.js';
import { type Database } from '../sign-in.js';
import { changeLtiTool, type LtiToolRow, type LtiToolValues } from './tools.js';

type Added = { tool: LtiToolRow; isNew: boolean; others: boolean } | 'removed' | undefined;

function insertTool(
  db: Database,
  actor: PeopleActor,
  policy: PeoplePolicy,
  values: LtiToolValues,
  id: string | undefined,
): Promise<Added> {
  return db.transaction(async (tx) => {
    if (!(await openScene(tx, actor, policy))) {
      return undefined;
    }
    const [tool] = await tx
      .insert(ltiTools)
      .values({ ...values, id, organisationId: actor.organisationId })
      .onConflictDoNothing({ target: ltiTools.id })
      .returning();
    if (tool) {
      const about = { targetId: tool.id, details: {} };
      await recordAudit(tx, actor, { action: 'lti_tool.registered', ...about });
      return { tool, isNew: true, others: false };
    }
    const [before] = await tx
      .select()
      .from(ltiTools)
      .where(eq(ltiTools.id, id as string));
    if (before.removedAt) {
      return 'removed';
    }
    const { others } = await recordOfTry(tx, actor, 'lti_tool', before.id);
    return { tool: before, isNew: false, others };
  });
}

/**
 * Undefined: the actor may not. With an `addKey`, sending it again registers no second tool: what
 * was sent last holds, unless somebody else has changed the tool since. `removed`: the tool of this
 * key was registered, and removed since.
 */
export async function createLtiTool(
  db: Database,
  actor: PeopleActor,
  policy: PeoplePolicy,
  { addKey, ...values }: LtiToolValues & { addKey?: string },
): Promise<LtiToolRow | 'removed' | undefined> {
  const id = addKey === undefined ? undefined : idOfTry('lti-tool', actor, addKey);
  const added = await insertTool(db, actor, policy, values, id);
  if (typeof added !== 'object') {
    return added;
  }
  if (added.isNew || added.others) {
    return added.tool;
  }
  const change = await changeLtiTool(db, actor, policy, added.tool.id, values);
  return change.status === 'changed' ? change.tool : added.tool;
}
