import { fetchCommunitySettings } from '../../../../_api/community';
import { adminPage, adminTitle } from '../../../_guard/admin-page';
import { problemOf } from '../../../_list/problem';
import { Screen } from './Screen';

export const generateMetadata = adminTitle('community');

export default adminPage('community', async ({ entry }) => {
  const settings = await fetchCommunitySettings();
  const view = settings.ok ? { settings: settings.data } : { problem: problemOf(settings) };
  return <Screen entry={entry} view={view} />;
});
