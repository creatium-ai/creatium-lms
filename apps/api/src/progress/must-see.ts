import { findGroup, unitVisible, type Among, type Database, type UnitScope } from '@open-lms/db';
import { type Principal } from '../auth/principal.js';
import { foundOr, NO_SUCH_GROUP } from '../groups/answer.js';
import { allows } from '../http/route.js';
import { noUnit } from '../routes/org-tree-answers.js';

/** A team the caller may not see is answered like one that nobody has. */
export async function mustSee(
  db: Database,
  scope: UnitScope,
  unit: string | undefined,
): Promise<void> {
  if (unit !== undefined && !(await unitVisible(db, scope, unit))) {
    throw noUnit();
  }
}

// As `GET /groups`: only who sees everyone's names sees groups, so a manager of some teams has none.
const READS_GROUPS = 'people.read';

/** The same for a team or a group. */
export async function mustSeeAmong(
  db: Database,
  { principal, scope }: { principal: Principal; scope: UnitScope },
  { unitId, groupId }: Among,
): Promise<void> {
  await mustSee(db, scope, unitId);
  if (groupId !== undefined) {
    const isOpen = allows(READS_GROUPS, principal);
    const group = isOpen ? await findGroup(db, principal.organisationId, groupId) : undefined;
    foundOr(group, NO_SUCH_GROUP);
  }
}
