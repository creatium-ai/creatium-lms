/** A lesson as the way through a course sees it. */
export interface Step {
  id: string;
  optional?: boolean;
  started?: boolean;
  done: boolean;
  /** The lessons that can open it. Left out: it is open. */
  waitsFor?: readonly string[];
}

/**
 * The lesson to do next: of the required ones and those they wait for, the one that is started, else
 * the first in the course. An optional one keeps its place, as a later one can close it for good. One
 * that is done comes last: a lesson still waits for it, so it has to be done again, as a failed test.
 */
export function openFirst<T extends Step>(steps: readonly T[]): T | undefined {
  const byId = new Map(steps.map((step) => [step.id, step]));
  const needed = new Set(steps.filter(({ optional, done }) => !optional && !done));
  // A set also visits what is added while it is read, once each.
  for (const { waitsFor = [] } of needed) {
    waitsFor.flatMap((id) => byId.get(id) ?? []).forEach((step) => needed.add(step));
  }
  const open = steps.filter((step) => needed.has(step) && step.waitsFor === undefined);
  const toDo = open.filter(({ done }) => !done);
  return toDo.find(({ started }) => started) ?? toDo[0] ?? open[0];
}
