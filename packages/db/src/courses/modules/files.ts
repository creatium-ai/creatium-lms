import { type AuditActor, type Transaction } from '../../audit.js';
import { recordDetached } from '../change-records.js';
import { type CopiedItem, type CopiedModule, type ItemAt } from './library.js';
import { type ModulePlan } from './plan.js';
import { type ReadItem } from './read.js';
import { type IncomingItem, type IncomingModule, itemColumns, keepsFile } from './values.js';

/** The items that are there, by id. */
export type HeldItems = ReadonlyMap<string, ReadItem>;

/** The first item sent to keep an uploaded video that it does not have. */
export function withoutFile(sent: readonly CopiedModule[], held: HeldItems): ItemAt | undefined {
  for (const [module, { items }] of sent.entries()) {
    const item = items.findIndex(({ id, content }) => {
      const kept = held.get(id ?? '');
      return content && keepsFile(content) && kept !== undefined && kept.videoId === null;
    });
    if (item >= 0) {
      return { module, item };
    }
  }
  return undefined;
}

/** The item as it should be, or undefined when it keeps something the course does not have. */
function filledIn({ content, ...item }: CopiedItem, held: HeldItems): IncomingItem | undefined {
  if (content && !keepsFile(content)) {
    return { ...item, ...itemColumns(content) };
  }
  const kept = held.get(item.id ?? '');
  if (!kept) {
    return undefined;
  }
  const { started: _started, ...values } = kept;
  return { ...values, ...item, ...(content && { completionPercent: content.completionPercent }) };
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

/** Keeps a record of each uploaded video that an item lets go: it plays something else, or is gone. */
export async function recordLetGo(
  tx: Transaction,
  actor: AuditActor,
  courseId: string,
  { items }: ModulePlan,
  held: HeldItems,
): Promise<void> {
  const others = items.changed.filter(({ id, videoId }) => held.get(id)?.videoId !== videoId);
  for (const id of [...items.removed, ...others.map((item) => item.id)]) {
    await recordDetached(tx, actor, courseId, held.get(id)?.videoId ?? null, id);
  }
}
