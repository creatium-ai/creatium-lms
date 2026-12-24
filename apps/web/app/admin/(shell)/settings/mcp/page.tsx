import { fetchMcpSettings } from '../../../../_api/mcp-settings';
import { adminPage, adminTitle } from '../../../_guard/admin-page';
import { problemOf } from '../../../_list/problem';
import { Screen } from './Screen';

export const generateMetadata = adminTitle('mcp');
export default adminPage('mcp', async ({ entry }) => {
  const result = await fetchMcpSettings();
  return (
    <Screen
      entry={entry}
      view={result.ok ? { settings: result.data } : { problem: problemOf(result) }}
    />
  );
});
