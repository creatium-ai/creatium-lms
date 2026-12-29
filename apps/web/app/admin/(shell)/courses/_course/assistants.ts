import 'server-only';
import { fetchMcpConnection } from '../../../../_api/mcp-connection';
import { offerOf, type ConnectOffer } from '../../../../_mcp/offer';

/** Null where no assistant can change a course, or when that could not be read. */
export async function loadAssistants(): Promise<ConnectOffer | null> {
  const answer = await fetchMcpConnection();
  if (!answer.ok) {
    return null;
  }
  return answer.data.writes === true ? offerOf(answer.data) : null;
}
