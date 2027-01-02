import { moduleName } from '../../../../../../_api/module-name';
import type { CourseModules } from '../../../../../../_api/course-shape';

export interface PartLesson {
  id: string;
  title: string;
  hidden: boolean;
  /** A lesson that only opens as a course of its own is shown, and cannot be taken. */
  canTake: boolean;
}

export interface PartModule {
  id: string;
  title: string;
  hidden: boolean;
  /** False for the one part of a course without modules: only its lesson can be taken. */
  isModule: boolean;
  canTake: boolean;
  lessons: readonly PartLesson[];
}

/** The course that parts are taken from, as it was read. */
export interface Source {
  id: string;
  revision: number;
  modules: readonly PartModule[];
}

/** What is chosen of it. The lessons of a chosen module are not chosen one by one. */
export interface Ticked {
  modules: readonly string[];
  lessons: readonly string[];
}

export const NONE: Ticked = { modules: [], lessons: [] };

/** The kinds a course of modules cannot open. `other` is one this page does not know. */
const WHOLE_ONLY: readonly string[] = ['coach', 'roleplay', 'other'];

export function sourceOf({ courseId, revision, modules }: CourseModules): Source {
  return {
    id: courseId,
    revision,
    modules: modules.map(({ id, title, hidden = false, items }, index) => {
      const lessons = items.map((item) => ({
        id: item.id,
        title: item.title,
        hidden: item.hidden ?? false,
        canTake: !WHOLE_ONLY.includes(item.content.kind),
      }));
      return {
        id,
        title: moduleName(title, index + 1),
        hidden,
        isModule: title !== null,
        canTake: lessons.length > 0 && lessons.every(({ canTake }) => canTake),
        lessons,
      };
    }),
  };
}

const without = (ids: readonly string[], gone: readonly string[]): string[] =>
  ids.filter((id) => !gone.includes(id));

/** A module takes its lessons along, so those are no longer chosen by themselves. */
export function tickModule(ticked: Ticked, { id, lessons }: PartModule, on: boolean): Ticked {
  const modules = without(ticked.modules, [id]);
  return {
    modules: on ? [...modules, id] : modules,
    lessons: without(
      ticked.lessons,
      lessons.map((lesson) => lesson.id),
    ),
  };
}

export function tickLesson(ticked: Ticked, id: string, on: boolean): Ticked {
  const lessons = without(ticked.lessons, [id]);
  return { ...ticked, lessons: on ? [...lessons, id] : lessons };
}

/** How many lessons would go in. */
export const countOf = (source: Source | null, { modules, lessons }: Ticked): number =>
  (source?.modules ?? [])
    .filter(({ id }) => modules.includes(id))
    .reduce((count, module) => count + module.lessons.length, lessons.length);
