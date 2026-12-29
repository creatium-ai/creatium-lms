import { desktopPage } from '../../../../../_desktop/Page';
import { adminPage, adminTitle } from '../../../../_guard/admin-page';

const title = 'Desktop app';
export const generateMetadata = adminTitle('general', { name: title });

export default adminPage('general', ({ me }) => desktopPage(true, me.organisationId), title);
