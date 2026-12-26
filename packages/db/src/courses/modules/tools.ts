import { type Transaction } from '../../audit.js';
import { holdLiveLtiTool } from '../../lti/tools.js';
import { withLiveTool } from '../content-values.js';
import { type CopiedItem, type CopiedModule, type NotOffered } from './library.js';
import { type NamedItem, type StoredItem } from './values.js';

/** Whether a tool may be opened at this address. The install decides, so its caller passes it in. */
export type MayOpenAt = (url: string) => boolean;

/** Where nobody says otherwise: a launch hands over a signed token, so only over https. */
export const overHttps: MayOpenAt = (url) => new URL(url).protocol === 'https:';

type ToolRefusal = 'no_such_tool' | 'tool_not_openable';

async function withTool(
  tx: Transaction,
  organisationId: string,
  item: CopiedItem,
  mayOpenAt: MayOpenAt,
): Promise<CopiedItem | ToolRefusal> {
  if (item.content?.kind !== 'lti') {
    return item;
  }
  const content = await withLiveTool(tx, organisationId, item.content);
  if (!content?.contentUrl) {
    return 'no_such_tool';
  }
  return mayOpenAt(content.contentUrl) ? { ...item, content } : 'tool_not_openable';
}

/**
 * Holds the tool of every lesson that opens one, so that its removal waits for this save, and gives
 * a lesson without an address that of its tool. Looked at here, the address is the one that will be
 * opened, whether the lesson was sent with it, copied with it, or has it from its tool. Otherwise
 * the first lesson whose tool is not there, or may not be opened.
 */
export async function withLiveTools(
  tx: Transaction,
  organisationId: string,
  sent: readonly CopiedModule[],
  mayOpenAt: MayOpenAt,
): Promise<CopiedModule[] | { status: ToolRefusal; at: NotOffered }> {
  const modules: CopiedModule[] = [];
  for (const [module, { items: held, ...rest }] of sent.entries()) {
    const items: CopiedItem[] = [];
    for (const [item, each] of held.entries()) {
      const kept = await withTool(tx, organisationId, each, mayOpenAt);
      if (typeof kept === 'string') {
        return { status: kept, at: { module, item } };
      }
      items.push(kept);
    }
    modules.push({ ...rest, items });
  }
  return modules;
}

/**
 * The first lesson whose tool was removed. That can happen only while its course is deleted: any
 * other course keeps its tools from being removed.
 */
export async function lessonWithoutTool(
  tx: Transaction,
  organisationId: string,
  modules: readonly { items: readonly Pick<StoredItem, 'id' | 'title' | 'ltiToolId'>[] }[],
): Promise<NamedItem | undefined> {
  const live = new Set<string>();
  for (const { id, title, ltiToolId } of modules.flatMap(({ items }) => items)) {
    if (ltiToolId === null || live.has(ltiToolId)) {
      continue;
    }
    if (!(await holdLiveLtiTool(tx, organisationId, ltiToolId))) {
      return { id, title };
    }
    live.add(ltiToolId);
  }
  return undefined;
}
