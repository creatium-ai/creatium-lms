/** A lesson as the way through a course sees it. */
export interface Step {
  id: string;
  optional?: boolean;
  done: boolean;
  /** The lessons that can open it. Left out: it is open. */
  waitsFor?: readonly string[];
}

/** The lesson to do first when every required one left to do waits, also when it is optional. */
export function openFirst<T extends Step>(steps: readonly T[]): T | undefined {
  const byId = new Map(steps.map((step) => [step.id, step]));
  const waiting = new Set(steps.filter(({ optional, done }) => !optional && !done));
  // A set also visits what is added while it is read, once each.
  for (const { waitsFor = [] } of waiting) {
    const before = waitsFor.flatMap((id) => byId.get(id) ?? []).filter(({ done }) => !done);
    const open = before.find((step) => step.waitsFor === undefined);
    if (open) {
      return open;
    }
    before.forEach((step) => waiting.add(step));
  }
  return undefined;
}
