import { type Opening, openingOf } from '../items/opening.js';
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

type Marked = Pick<CopiedItem, 'optional' | 'hidden' | 'textAbove' | keyof Opening>;

const marksOf = (sent: Marked, before: Marked = {}) => ({
  optional: sent.optional ?? before.optional ?? false,
  hidden: sent.hidden ?? before.hidden ?? false,
  ...openingOf(sent, before),
  textAbove: textOf(sent.textAbove, before.textAbove),
});

/** A save never says how a package is done, as only its upload knows: that stays as it is. */
const ruleKept = (content: ItemContentValues, before?: ReadItem) =>
  content.kind === 'scorm' && before?.kind === 'scorm'
    ? { completionRule: before.completionRule }
    : {};

/** Content that does not say how groups do it leaves that as it is, while the kind stays too. */
const groupsKept = (content: ItemContentValues, before?: ReadItem) =>
  content.groupMode === undefined && before?.kind === content.kind
    ? { groupMode: before.groupMode, groupSetId: before.groupSetId }
    : {};

/** What was sent for a lesson with files, from a page that does not know it can have several. */
function withItsFiles(content: ItemContentValues, before: ReadItem | undefined): ItemContentValues {
  const isToldOf = !content.fileId || content.moreFileIds !== undefined;
  if (isToldOf || !before || content.fileId !== before.fileId) {
    return content;
  }
  const { moreFileIds, completionRule } = before;
  return { ...content, moreFileIds, completionRule };
}

const FILES = ',file';

/** A page from before learners could add files says nothing of them, which turns nothing off. */
const waysOf = ({ filesNotSaid, handInWays }: ItemContentValues, before: ReadItem | undefined) =>
  filesNotSaid && handInWays && before?.handInWays?.endsWith(FILES)
    ? { handInWays: `${handInWays}${FILES}` }
    : {};

/** The item as it should be, or undefined when it keeps something the course does not have. */
function filledIn({ content, ...item }: CopiedItem, held: HeldItems): IncomingItem | undefined {
  const before = held.get(item.id ?? '');
  const marks = marksOf(item, before);
  if (content && !keepsFile(content)) {
    const kept = {
      ...ruleKept(content, before),
      ...groupsKept(content, before),
      ...waysOf(content, before),
    };
    return { ...item, ...marks, ...itemColumns(withItsFiles(content, before)), ...kept };
  }
  if (!before) {
    return undefined;
  }
  const { started: _started, answered: _answered, ...values } = before;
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
