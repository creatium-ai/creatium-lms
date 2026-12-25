import { type Transaction } from '../../audit.js';
import { withLiveTool } from '../content-values.js';
import { type CopiedItem, type CopiedModule, type NotOffered } from './library.js';

async function withTool(
  tx: Transaction,
  organisationId: string,
  item: CopiedItem,
): Promise<CopiedItem | undefined> {
  if (item.content?.kind !== 'lti') {
    return item;
  }
  const content = await withLiveTool(tx, organisationId, item.content);
  return content && { ...item, content };
}

/**
 * Holds the tool of every lesson that opens one, so that its removal waits for this save, and gives
 * a lesson without an address that of its tool. Otherwise the first lesson whose tool is not there.
 */
export async function withLiveTools(
  tx: Transaction,
  organisationId: string,
  sent: readonly CopiedModule[],
): Promise<CopiedModule[] | NotOffered> {
  const modules: CopiedModule[] = [];
  for (const [module, { items: held, ...rest }] of sent.entries()) {
    const items: CopiedItem[] = [];
    for (const [item, each] of held.entries()) {
      const kept = await withTool(tx, organisationId, each);
      if (!kept) {
        return { module, item };
      }
      items.push(kept);
    }
    modules.push({ ...rest, items });
  }
  return modules;
}
