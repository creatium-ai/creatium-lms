import type { CopiedItem, CopiedModule } from './library.js';
import type { ReadItem } from './read.js';
import { type IncomingItem, type IncomingModule, itemColumns, keepsFile } from './values.js';

/** The items that are there, by id. */
export type HeldItems = ReadonlyMap<string, ReadItem>;

/** The item as it should be, or undefined when it keeps something the course does not have. */
function filledIn(
  { content, optional, ...item }: CopiedItem,
  held: HeldItems,
): IncomingItem | undefined {
  const before = held.get(item.id ?? '');
  const mark = optional ?? before?.optional ?? false;
  if (content && !keepsFile(content)) {
    return { ...item, optional: mark, ...itemColumns(content) };
  }
  if (!before) {
    return undefined;
  }
  const { started: _started, answered: _answered, ...values } = before;
  return {
    ...values,
    ...item,
    optional: mark,
    ...(content && { completionPercent: content.completionPercent }),
  };
}

export function allFilledIn(
  sent: readonly CopiedModule[],
  held: HeldItems,
): IncomingModule[] | undefined {
  const modules: IncomingModule[] = [];
  for (const module of sent) {
    const items = module.items.map((item) => filledIn(item, held));
    if (items.includes(undefined)) {
      return undefined;
    }
    modules.push({ ...module, items: items as IncomingItem[] });
  }
  return modules;
}
