import {
  courseGroupName,
  courseGroupSetName,
  findGroup,
  unitVisible,
  type Among,
  type Database,
  type UnitScope,
} from '@open-lms/db';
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

interface Reader {
  principal: Principal;
  scope: UnitScope;
}

async function mustSeeGroup(db: Database, { principal }: Reader, id: string): Promise<void> {
  const isOpen = allows(READS_GROUPS, principal);
  const group = isOpen ? await findGroup(db, principal.organisationId, id) : undefined;
  foundOr(group, NO_SUCH_GROUP);
}

/** What the audit log calls a group or a set of the course itself. Empty for everything else. */
export interface NamedAmong {
  courseGroup?: string;
  groupSet?: string;
}

/**
 * The same for a team, a group, or a group or a set of this course. Of those last two a manager of
 * some teams sees the ones with somebody of these teams in them.
 */
export async function mustSeeAmong(
  db: Database,
  reader: Reader,
  courseId: string,
  { unitId, groupId, courseGroupId, courseGroupSetId }: Among,
): Promise<NamedAmong> {
  const { scope } = reader;
  await mustSee(db, scope, unitId);
  if (groupId !== undefined) {
    await mustSeeGroup(db, reader, groupId);
  }
  if (courseGroupId !== undefined) {
    const name = await courseGroupName(db, scope, { courseId, id: courseGroupId });
    return { courseGroup: foundOr(name, NO_SUCH_GROUP) };
  }
  if (courseGroupSetId !== undefined) {
    const name = await courseGroupSetName(db, scope, { courseId, id: courseGroupSetId });
    return { groupSet: foundOr(name, NO_SUCH_GROUP) };
  }
  return {};
}
