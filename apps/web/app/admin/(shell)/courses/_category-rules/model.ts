import type { CategoryRule, CategoryRuleCountBody } from '@open-lms/contracts';
import type { Audience } from '../_actions/assign';
import { ASSIGN_COPY } from '../_assigned/assign-copy';
import { dueText } from '../_due/due-copy';
import { coursesText } from './copy';

/** One rule as its row shows it: the category, then who gets it. */
export interface CategoryRow {
  id: string;
  category: string;
  name: string;
  caption: string;
}

function whoOf(target: CategoryRule['target']): string {
  if (target.kind === 'organisation') {
    return ASSIGN_COPY.everyone;
  }
  const below = target.kind === 'unit' && target.includeDescendants;
  return below ? `${target.name} and the teams below it` : target.name;
}

export function toCategoryRow({ id, category, target, due, courses }: CategoryRule): CategoryRow {
  const name = whoOf(target);
  const said = [name, coursesText(courses), dueText(due)].filter((part) => part !== null);
  return { id, category, name, caption: said.join(' • ') };
}

export const targetOf = (
  who: Audience,
  includeDescendants: boolean,
): CategoryRuleCountBody['target'] =>
  who.kind === 'group'
    ? { kind: 'group', groupId: who.id }
    : { kind: 'unit', orgUnitId: who.id, includeDescendants };
