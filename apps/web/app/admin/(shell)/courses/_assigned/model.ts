import type { DueDate, EnrolmentRule, EnrolmentRuleTarget } from '@open-lms/contracts';
import type { Audience, Finishers } from '../_actions/assign';
import { dueText } from '../_due/due-copy';
import { finishersOf } from './after-copy';
import { ASSIGN_COPY as C, fromCategory } from './assign-copy';

/** Who gets the course by one rule, as its row shows it. */
export interface AssignedRow {
  id: string;
  name: string;
  caption: string;
  due: DueDate;
  /** The name is that of a course, and whoever finishes it gets this one. */
  afterCourse?: true;
  /** With `afterCourse`: whoever is enrolled in it gets this one. */
  enrolled?: true;
  /** It comes with its category, so it is changed there and not here. */
  category?: string;
}

function whoOf(
  target: EnrolmentRule['target'],
): Pick<AssignedRow, 'name' | 'caption' | 'afterCourse' | 'enrolled'> {
  if (target.kind === 'organisation') {
    return { name: C.everyone, caption: C.everyoneCaption };
  }
  if (target.kind === 'group') {
    return { name: target.name, caption: C.group };
  }
  if (target.kind === 'course' && target.enrolled) {
    return { name: target.name, caption: C.inCourse, afterCourse: true, enrolled: true };
  }
  if (target.kind === 'course') {
    return { name: target.name, caption: C.afterCourse, afterCourse: true };
  }
  return { name: target.name, caption: target.includeDescendants ? C.teamBelow : C.teamAlone };
}

export function toAssignedRow({ id, target, due, category }: EnrolmentRule): AssignedRow {
  const { caption, ...who } = whoOf(target);
  const from = category === undefined ? null : fromCategory(category);
  const said = [caption, from, dueText(due)].filter((part) => part !== null);
  const given = category === undefined ? {} : { category };
  return { id, ...who, ...given, caption: said.join(' • '), due };
}

/** Whose due date it is. The name alone would be read as the date of the other course. */
export const dueNameOf = ({ name, afterCourse, enrolled }: AssignedRow): string =>
  afterCourse ? finishersOf(name, enrolled) : name;

/** Who a rule covers. Only a team has something below it, so the choice counts for a team only. */
export function targetOf(who: Audience | Finishers, includeBelow: boolean): EnrolmentRuleTarget {
  switch (who.kind) {
    case 'group':
      return { kind: 'group', groupId: who.id };
    case 'course':
      return {
        kind: 'course',
        afterCourseId: who.id,
        ...(who.enrolled && { enrolled: who.enrolled }),
      };
    default:
      return { kind: 'unit', orgUnitId: who.id, includeDescendants: includeBelow };
  }
}
