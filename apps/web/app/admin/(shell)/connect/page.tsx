import { loadMcpConnection } from '../../../_api/mcp-connection';
import { offerOf } from '../../../_mcp/offer';
import { adminPage, adminTitle } from '../../_guard/admin-page';
import { problemOf } from '../../_list/problem';
import { ConnectScreen } from './ConnectScreen';

export const generateMetadata = adminTitle('connect');
export default adminPage('connect', async ({ entry }) => {
  const answer = await loadMcpConnection();
  return (
    <ConnectScreen
      entry={entry}
      view={answer.ok ? { offer: offerOf(answer.data) } : { problem: problemOf(answer) }}
    />
  );
});
