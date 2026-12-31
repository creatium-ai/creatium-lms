import { percentOf } from '../_courses/course-row';
import { nextItemOf, type Course, type CourseItem, type CourseModule } from '../_learning/model';
import { coursePath } from '../_ui/routes';
import type { HomeCourse, HomeModule } from './model';

type Part = Pick<CourseModule, 'id' | 'title' | 'items' | 'opensAfter'>;

const shareOf = ({ done, progress = 0 }: CourseItem): number => (done ? 1 : progress);

/** The average of its items, as the server counts a whole course. */
const percentIn = (items: readonly CourseItem[]): number =>
  percentOf(items.reduce((sum, item) => sum + shareOf(item), 0) / (items.length || 1));

/** What counts in it: the required lessons, or all where none is required. */
function countedIn(items: readonly CourseItem[]): readonly CourseItem[] {
  const required = items.filter((item) => !item.optional);
  return required.length > 0 ? required : items;
}

function stateOf({ items }: Part, next: CourseItem | undefined): HomeModule['state'] {
  if (next !== undefined && items.includes(next)) {
    return 'current';
  }
  if (items.length > 0 && countedIn(items).every(({ done }) => done)) {
    return 'done';
  }
  return items.some(({ done, started }) => done || started) ? 'started' : 'not_started';
}

/** Modules without a name are shown under the course's own: such a course was never divided. */
const isDivided = ({ title, modules }: Course): boolean =>
  modules.length > 1 || modules[0]?.title !== title;

const lessonsOf = ({ modules }: Course): Part[] =>
  modules.flatMap(({ items, opensAfter }) =>
    items.map((item) => ({ id: item.id, title: item.title, items: [item], opensAfter })),
  );

const optionalOnly = ({ items }: Part): boolean => items.every((item) => item.optional);

function hrefOf(courseId: string, part: Part, next: CourseItem | undefined): string {
  // One that waits for another has nothing to open yet; the course's page says for which.
  if (part.opensAfter !== null) {
    return coursePath(courseId);
  }
  if (next && part.items.includes(next)) {
    return next.href;
  }
  const [first] = part.items;
  const item = optionalOnly(part)
    ? part.items.find(({ done, opensAfter }) => !done && opensAfter === undefined)
    : nextItemOf({ modules: [part] });
  return item?.href ?? (first && !first.opensAfter ? first.href : coursePath(courseId));
}

/** The cards beside the course: its modules, or its lessons where it has no modules. */
export function homeModules(course: Course): Pick<HomeCourse, 'unit' | 'modules'> {
  const lessons = lessonsOf(course);
  if (lessons.length <= 1) {
    return { unit: 'Lessons', modules: [] };
  }
  const divided = isDivided(course);
  // Also in a finished course: a lesson added since is the only thing left to do in it.
  const next = nextItemOf(course);
  const parts: Part[] = divided ? [...course.modules] : lessons;
  return {
    unit: divided ? 'Modules' : 'Lessons',
    modules: parts.map((part) => ({
      id: part.id,
      title: part.title,
      state: stateOf(part, next),
      percent: percentIn(countedIn(part.items)),
      ...(optionalOnly(part) && { optional: true }),
      href: hrefOf(course.id, part, next),
    })),
  };
}
