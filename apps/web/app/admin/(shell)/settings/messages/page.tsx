import { fetchMessageReports, fetchMessageSettings } from '../../../../_api/messages';
import { adminPage, adminTitle } from '../../../_guard/admin-page';
import { problemOf } from '../../../_list/problem';
import { Screen, type View } from './Screen';

export const generateMetadata = adminTitle('messages');

async function read(): Promise<View> {
  const [settings, reports] = await Promise.all([fetchMessageSettings(), fetchMessageReports()]);
  if (!settings.ok) {
    return { problem: problemOf(settings) };
  }
  return reports.ok
    ? { settings: settings.data, reports: reports.data.items }
    : { problem: problemOf(reports) };
}

export default adminPage('messages', async ({ entry }) => (
  <Screen entry={entry} view={await read()} />
));
