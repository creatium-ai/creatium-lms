import type { DueDate, EnrolmentRule, EnrolmentRuleTarget } from '@open-lms/contracts';
import type { Audience } from '../_actions/assign';
import { dueText } from '../_due/due-copy';
import { ASSIGN_COPY as C } from './assign-copy';

/** One group or team that gets the course, as its row shows it. */
export interface AssignedRow {
  id: string;
  name: string;
  caption: string;
  due: DueDate;
}

function whoOf(target: EnrolmentRule['target']): Pick<AssignedRow, 'name' | 'caption'> {
  if (target.kind === 'organisation') {
    return { name: C.everyone, caption: C.everyoneCaption };
  }
  if (target.kind === 'group') {
    return { name: target.name, caption: C.group };
  }
  if (target.kind === 'course') {
    return { name: target.name, caption: C.afterCourse };
  }
  return { name: target.name, caption: target.includeDescendants ? C.teamBelow : C.teamAlone };
}

export function toAssignedRow({ id, target, due }: EnrolmentRule): AssignedRow {
  const { name, caption } = whoOf(target);
  const when = dueText(due);
  return { id, name, caption: when === null ? caption : `${caption} • ${when}`, due };
}

/** Who a rule covers. A group has nothing below it, so the choice counts for a team only. */
export const targetOf = (audience: Audience, includeBelow: boolean): EnrolmentRuleTarget =>
  audience.kind === 'group'
    ? { kind: 'group', groupId: audience.id }
    : { kind: 'unit', orgUnitId: audience.id, includeDescendants: includeBelow };
