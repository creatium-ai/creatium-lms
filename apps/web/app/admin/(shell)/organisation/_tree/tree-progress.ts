import type { OrgUnit } from '@open-lms/contracts';
import type { Standing } from '../_data/unit-page';
import type { TreeAction, TreeState } from './tree-state';

export type Progress = Readonly<Record<string, Standing>>;

/** What one page of a group brings. */
export interface LoadedPage {
  units: readonly OrgUnit[];
  next: string | null;
  progress?: Progress;
}

/** A unit and those above it, as they are drawn; the key of the top group ends it. */
function lineUp(state: TreeState, id: string): string[] {
  const line: string[] = [];
  for (let at: string | undefined = id; at; at = state.placedIn[at]) {
    line.push(at);
  }
  return line;
}

/** The units whose people a change made more or fewer: their numbers were counted before it. */
function countedBefore(state: TreeState, action: TreeAction): string[] {
  if (action.type === 'moved') {
    return [...lineUp(state, action.from), ...action.unit.path.map(({ id }) => id)];
  }
  const isRecount =
    action.type === 'saved' && state.units[action.unit.id]?.memberCount !== action.unit.memberCount;
  return isRecount ? lineUp(state, action.unit.id) : [];
}

/** What is still known after a change. An old number is not shown; the next load brings a new one. */
export function progressAfter(state: TreeState, action: TreeAction): Progress {
  const old = countedBefore(state, action);
  return old.length === 0
    ? state.progress
    : Object.fromEntries(Object.entries(state.progress).filter(([id]) => !old.includes(id)));
}
