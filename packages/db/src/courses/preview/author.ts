import { and, eq, isNull } from 'drizzle-orm';
import { type Transaction } from '../../audit.js';
import { openOrganisation } from '../../company-access.js';
import * as schema from '../../schema.js';

const { roleAssignments, users } = schema;

export interface Previewer {
  organisationId: string;
  userId: string;
}

/**
 * The roles a person has over the whole organisation right now, to ask again during an answer that
 * takes long. None once they are deactivated or the organisation is closed.
 */
export async function rolesNow(
  tx: Transaction,
  { organisationId, userId }: Previewer,
): Promise<string[]> {
  const rows = await tx
    .select({ role: roleAssignments.role })
    .from(roleAssignments)
    .innerJoin(users, eq(users.id, roleAssignments.userId))
    .where(
      and(
        eq(users.id, userId),
        eq(users.organisationId, organisationId),
        eq(users.status, 'active'),
        isNull(roleAssignments.orgUnitId),
        openOrganisation(users.organisationId),
      ),
    );
  return rows.map(({ role }) => role);
}

/** What a package calls the person who looks at it, as it would call a learner. */
export async function previewerName(
  tx: Transaction,
  { userId }: Pick<Previewer, 'userId'>,
): Promise<string> {
  const [found] = await tx
    .select({ name: users.displayName })
    .from(users)
    .where(eq(users.id, userId));
  return found?.name ?? '';
}
