import type { CopiedItem, CopiedModule } from './library.js';
import type { ReadItem } from './read.js';
import { type IncomingItem, type IncomingModule, itemColumns } from './values.js';

type HeldItems = ReadonlyMap<string, ReadItem>;

/** The item as it should be, or undefined when it keeps something the course does not have. */
function filledIn({ content, ...item }: CopiedItem, held: HeldItems): IncomingItem | undefined {
  const before = held.get(item.id ?? '');
  if (content) {
    const columns = itemColumns(content);
    if (
      !content.choiceId &&
      before?.ltiToolId &&
      before.ltiToolId === columns.ltiToolId &&
      before.contentUrl === columns.contentUrl
    ) {
      columns.ltiParams = before.ltiParams ?? null;
    }
    return { ...item, ...columns };
  }
  if (!before) {
    return undefined;
  }
  const { started: _started, ...values } = before;
  return { ...values, ...item };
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
