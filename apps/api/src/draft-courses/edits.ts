import { type SavedItem, type SavedModule } from '@open-lms/contracts';

/** Where a lesson stands: which module and which place in it, both counted from 0. */
export interface Place {
  module: number;
  item: number;
}

type Modules = readonly SavedModule[];

/** The place people count from 1, in a list of this length. None, or one after the end, is the end. */
const indexOf = (position: number | undefined, length: number): number =>
  position === undefined ? length : Math.min(position - 1, length);

const inserted = <T>(list: readonly T[], at: number, one: T): T[] => [
  ...list.slice(0, at),
  one,
  ...list.slice(at),
];

const isId = (id: string | undefined, asked: string): boolean =>
  id?.toLowerCase() === asked.toLowerCase();

const withItems = (
  modules: Modules,
  at: number,
  change: (items: SavedItem[]) => SavedItem[],
): SavedModule[] =>
  modules.map((module, index) =>
    index === at ? { ...module, items: change(module.items) } : module,
  );

/** The modules with one more, and the place it got. */
export function withModule(modules: Modules, title: string, position?: number) {
  const at = indexOf(position, modules.length);
  return { modules: inserted(modules, at, { title, items: [] }), at };
}

export interface ModuleChange {
  title?: string;
  position?: number;
}

/** A new name, a new place or both, with all its lessons. Undefined when there is no such module. */
export function withChangedModule(
  modules: Modules,
  moduleId: string,
  { title, position }: ModuleChange,
): { modules: SavedModule[]; at: number } | undefined {
  const from = modules.findIndex(({ id }) => isId(id, moduleId));
  if (from < 0) {
    return undefined;
  }
  const held = modules[from];
  const others = modules.filter((_, index) => index !== from);
  const at = position === undefined ? from : indexOf(position, others.length);
  const changed = title === undefined ? held : { ...held, title };
  return { modules: inserted(others, at, changed), at };
}

/** Undefined when the course has no such module. */
export function placeOf(modules: Modules, moduleId: string, position?: number): Place | undefined {
  const module = modules.findIndex(({ id }) => isId(id, moduleId));
  return module < 0 ? undefined : { module, item: indexOf(position, modules[module].items.length) };
}

export const withItem = (modules: Modules, place: Place, item: SavedItem): SavedModule[] =>
  withItems(modules, place.module, (items) => inserted(items, place.item, item));

/** Where a lesson is. Undefined when the course has no such lesson. */
export function lessonPlace(modules: Modules, lessonId: string): Place | undefined {
  for (const [module, { items }] of modules.entries()) {
    const item = items.findIndex(({ id }) => isId(id, lessonId));
    if (item >= 0) {
      return { module, item };
    }
  }
  return undefined;
}

export interface ItemChange {
  title?: string;
  moduleId?: string;
  position?: number;
}

/** A new name, a new place or both. Named without a place, its own module leaves it where it is. */
export function withChangedItem(
  modules: Modules,
  lessonId: string,
  { title, moduleId, position }: ItemChange,
): { modules: SavedModule[]; place: Place } | 'no_lesson' | 'no_module' {
  const from = lessonPlace(modules, lessonId);
  if (!from) {
    return 'no_lesson';
  }
  const held = modules[from.module];
  const lesson = held.items[from.item];
  const changed = title === undefined ? lesson : { ...lesson, title };
  const others = withItems(modules, from.module, (items) =>
    items.filter((_, at) => at !== from.item),
  );
  const target = moduleId ?? held.id ?? '';
  const stays = position === undefined && isId(held.id, target);
  const place = stays ? from : placeOf(others, target, position);
  return place ? { modules: withItem(others, place, changed), place } : 'no_module';
}
