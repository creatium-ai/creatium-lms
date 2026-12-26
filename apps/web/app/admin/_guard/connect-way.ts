import 'server-only';
import { loadMcpConnection } from '../../_api/mcp-connection';
import { namesOf } from '../../_mcp/assistants.data';
import { offerOf } from '../../_mcp/offer';
import { canOpen, type Access } from '../_menu/access';
import { entryByKey } from '../_menu/menu';
import type { ConnectWay } from '../_ui/shell-model';

/**
 * Where this person connects an assistant: who sets them up does it beside the switches. Null
 * when there is nothing to connect, or when that could not be read.
 */
export async function connectWay(me: Access): Promise<ConnectWay | null> {
  const answer = await loadMcpConnection().catch(() => null);
  const offer = answer?.ok ? offerOf(answer.data) : null;
  if (offer === null) {
    return null;
  }
  const settings = entryByKey('mcp');
  const { path } = canOpen(me, settings) ? settings : entryByKey('connect');
  const { assistants } = offer;
  return { label: `Connect ${namesOf(assistants)}`, names: namesOf(assistants, 'and'), path };
}
