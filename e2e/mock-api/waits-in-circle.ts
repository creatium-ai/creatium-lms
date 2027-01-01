// Whether lessons or modules of a course would wait for each other, which the real API refuses.
import type { CourseModule } from '@open-lms/contracts';

type Waiting = Pick<CourseModule, 'id' | 'opens'>;

const askedBy = ({ opens }: Waiting): string[] =>
  (opens?.when?.conditions ?? []).map((one) => ('lesson' in one ? one.lesson : one.module));

export function waitsInCircle(modules: readonly CourseModule[]): boolean {
  // A lesson waits for what its module waits for, and a module is done with its lessons.
  const asked = new Map<string, string[]>();
  for (const module of modules) {
    asked.set(
      module.id,
      module.items.map(({ id }) => id),
    );
    for (const item of module.items) {
      asked.set(item.id, [...askedBy(item), ...askedBy(module)]);
    }
  }
  const reaches = (from: string, to: string, seen: Set<string>): boolean =>
    (asked.get(from) ?? []).some((next) => {
      if (next === to) {
        return true;
      }
      const isNew = !seen.has(next);
      seen.add(next);
      return isNew && reaches(next, to, seen);
    });
  return [...asked.keys()].some((id) => reaches(id, id, new Set()));
}
