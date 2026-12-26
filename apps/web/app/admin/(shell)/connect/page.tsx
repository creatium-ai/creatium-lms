import { loadMcpConnection } from '../../../_api/mcp-connection';
import { namesOf } from '../../../_mcp/assistants.data';
import { offerOf } from '../../../_mcp/offer';
import { adminPage, adminTitle } from '../../_guard/admin-page';
import { problemOf } from '../../_list/problem';
import { ConnectScreen } from './ConnectScreen';

/** Only those that are on. Undefined leaves the entry's own name. */
async function assistantNames(): Promise<string | undefined> {
  const answer = await loadMcpConnection();
  const offer = answer.ok ? offerOf(answer.data) : null;
  return offer ? namesOf(offer.assistants, 'and') : undefined;
}

export const generateMetadata = adminTitle('connect', { name: assistantNames });
export default adminPage('connect', async ({ entry }) => {
  const answer = await loadMcpConnection();
  return (
    <ConnectScreen
      entry={entry}
      view={answer.ok ? { offer: offerOf(answer.data) } : { problem: problemOf(answer) }}
    />
  );
});
