import { fetchMeetingServer } from '../../../../_api/meeting-server';
import { adminPage, adminTitle } from '../../../_guard/admin-page';
import { MeetingsScreen } from './MeetingsScreen';

export const generateMetadata = adminTitle('meetings');

export default adminPage('meetings', async () => {
  const settings = await fetchMeetingServer();
  return <MeetingsScreen view={settings.ok ? settings.data : null} />;
});
