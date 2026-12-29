import { desktopPage } from '../../../../../_desktop/Page';
import { adminPage, adminTitle } from '../../../../_guard/admin-page';

const name = 'Desktop app';
export const generateMetadata = adminTitle('general', { name });

export default adminPage('general', ({ me }) => desktopPage(true, me.organisationId), name);
