import { desktopPage } from '../../../../../_desktop/Page';
import { adminPage, adminTitle } from '../../../../_guard/admin-page';

export const generateMetadata = adminTitle('general', { name: 'Desktop app' });

export default adminPage('general', ({ me }) => desktopPage(true, me.organisationId));
