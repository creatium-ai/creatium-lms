import { adminPage, adminTitle } from '../../../../_guard/admin-page';
import { ADD } from '../_copy';
import { ReportFormScreen } from '../_screen/ReportFormScreen';

export const generateMetadata = adminTitle('analytics', { name: ADD });

export default adminPage('analytics', ({ me }) => (
  <ReportFormScreen report={null} groups={me.permissions.includes('people.read')} />
));
