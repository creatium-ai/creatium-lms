import { openingOf } from '../items/opening.js';
import type { CopiedItem, CopiedModule } from './library.js';
import type { ReadItem, ReadModule } from './read.js';
import {
  type IncomingItem,
  type IncomingModule,
  type ItemContentValues,
  itemColumns,
  keepsFile,
} from './values.js';

/** Nothing sent keeps the text there is, and null takes it away. */
const textOf = (sent?: string | null, before?: string | null): string | null =>
  (sent === undefined ? before : sent) ?? null;

/** The items that are there, by id. */
export type HeldItems = ReadonlyMap<string, ReadItem>;

type Marked = Pick<CopiedItem, 'optional' | 'hidden' | 'opensAt' | 'opensAfterDays' | 'textAbove'>;

const marksOf = (sent: Marked, before: Marked = {}) => ({
  optional: sent.optional ?? before.optional ?? false,
  hidden: sent.hidden ?? before.hidden ?? false,
  ...openingOf(sent, before),
  textAbove: textOf(sent.textAbove, before.textAbove),
});

/** What was sent for a lesson with files, from a page that does not know it can have several. */
function withItsFiles(content: ItemContentValues, before: ReadItem | undefined): ItemContentValues {
  const isToldOf = content.fileId == null || content.moreFileIds !== undefined;
  if (isToldOf || !before || content.fileId !== before.fileId) {
    return content;
  }
  const { moreFileIds, completionRule } = before;
  return { ...content, moreFileIds, completionRule };
}

/** The item as it should be, or undefined when it keeps something the course does not have. */
function filledIn({ content, ...item }: CopiedItem, held: HeldItems): IncomingItem | undefined {
  const before = held.get(item.id ?? '');
  const marks = marksOf(item, before);
  if (content && !keepsFile(content)) {
    return { ...item, ...marks, ...itemColumns(withItsFiles(content, before)) };
  }
  if (!before) {
    return undefined;
  }
  const { started: _started, ...values } = before;
  return {
    ...values,
    ...item,
    ...marks,
    ...(content && { completionPercent: content.completionPercent }),
  };
}

/** The modules as they should be. What an author left out stays as it is `current`ly. */
export function allFilledIn(
  sent: readonly CopiedModule[],
  held: HeldItems,
  current: readonly Omit<ReadModule, 'title' | 'items'>[],
): IncomingModule[] | undefined {
  const now = new Map(current.map((module) => [module.id, module]));
  const modules: IncomingModule[] = [];
  for (const module of sent) {
    const items = module.items.map((item) => filledIn(item, held));
    if (items.includes(undefined)) {
      return undefined;
    }
    const before = now.get(module.id ?? '');
    const { hidden, ...opening } = marksOf(module, before);
    const textBelow = textOf(module.textBelow, before?.textBelow);
    modules.push({ ...module, hidden, ...opening, textBelow, items: items as IncomingItem[] });
  }
  return modules;
}
