import { type Transaction } from '../../audit.js';
import { holdLiveLtiTool } from '../../lti/tools.js';
import { withLiveTool } from '../content-values.js';
import { type CopiedItem, type CopiedModule, type NotOffered } from './library.js';
import { type NamedItem, type StoredItem } from './values.js';

/** Whether a tool may be opened at this address. The install decides, so its caller passes it in. */
export type MayOpenAt = (url: string) => boolean;

/** Where nobody says otherwise: a launch hands over a signed token, so only over https. */
export const overHttps: MayOpenAt = (url) => new URL(url).protocol === 'https:';

interface Owner {
  organisationId: string;
  userId: string | null;
  held: ReadonlyMap<string, StoredItem>;
}

type ToolRefusal = 'no_such_tool' | 'tool_not_openable';

async function withTool(
  tx: Transaction,
  owner: Owner,
  item: CopiedItem,
  mayOpenAt: MayOpenAt,
): Promise<CopiedItem | ToolRefusal> {
  if (item.content?.kind !== 'lti') {
    return item;
  }
  const previous = owner.held.get(item.id ?? '');
  const content = await withLiveTool(
    tx,
    owner.organisationId,
    item.content,
    owner.userId,
    previous,
  );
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
  owner: Owner,
  sent: readonly CopiedModule[],
  mayOpenAt: MayOpenAt,
): Promise<CopiedModule[] | { status: ToolRefusal; at: NotOffered }> {
  const modules: CopiedModule[] = [];
  for (const [module, { items: held, ...rest }] of sent.entries()) {
    const items: CopiedItem[] = [];
    for (const [item, each] of held.entries()) {
      const kept = await withTool(tx, owner, each, mayOpenAt);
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
 * The lessons whose tool was removed, in their order. That can happen only while their course is
 * deleted: any other course keeps its tools from being removed.
 */
export async function lessonsWithoutTool(
  tx: Transaction,
  organisationId: string,
  modules: readonly { items: readonly Pick<StoredItem, 'id' | 'title' | 'ltiToolId'>[] }[],
): Promise<NamedItem[]> {
  const isLive = new Map<string, boolean>();
  const without: NamedItem[] = [];
  for (const { id, title, ltiToolId } of modules.flatMap(({ items }) => items)) {
    if (ltiToolId === null) {
      continue;
    }
    const live =
      isLive.get(ltiToolId) ?? Boolean(await holdLiveLtiTool(tx, organisationId, ltiToolId));
    isLive.set(ltiToolId, live);
    if (!live) {
      without.push({ id, title });
    }
  }
  return without;
}
