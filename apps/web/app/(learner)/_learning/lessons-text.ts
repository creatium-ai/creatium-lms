import type { CourseModule } from './model';

/** How many count. It says so when the list has optional ones as well. */
export function lessonsText(count: number, modules: readonly CourseModule[]): string {
  const hasOptional = modules.some(({ items }) => items.some((item) => item.optional));
  const lesson = hasOptional ? 'required lesson' : 'lesson';
  return count === 1 ? `1 ${lesson}` : `${count} ${lesson}s`;
}
